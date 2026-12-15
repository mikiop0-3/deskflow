import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { Agent } from 'node:http';
import { Client } from 'minio';
import { readPort } from '../config';
import { maxBytes } from './screenshot';

@Injectable()
export class ObjectStorage {
  private readonly log = new Logger(ObjectStorage.name);
  private readonly bucket = process.env.MINIO_BUCKET ?? 'deskflow-screenshots';
  private readonly agent = new Agent({ keepAlive: true, timeout: 8000 });
  private connection?: Client;

  onModuleDestroy() { this.agent.destroy(); }

  private client() {
    if (!this.connection) {
      const { MINIO_HOST, MINIO_ACCESS_KEY, MINIO_SECRET_KEY_FILE } = process.env;
      if (!MINIO_HOST || !MINIO_ACCESS_KEY || !MINIO_SECRET_KEY_FILE) throw new Error('Missing storage configuration');
      this.connection = new Client({
        endPoint: MINIO_HOST, port: readPort('MINIO_PORT', 9000), useSSL: false,
        accessKey: MINIO_ACCESS_KEY, secretKey: readFileSync(MINIO_SECRET_KEY_FILE, 'utf8').trim(),
        region: 'us-east-1', transportAgent: this.agent,
      });
    }
    return this.connection;
  }

  private async run<T>(operation: (client: Client) => Promise<T>) {
    try { return await operation(this.client()); }
    catch {
      this.log.warn('Screenshot storage operation failed.');
      throw new ServiceUnavailableException('Screenshot storage is unavailable.');
    }
  }

  async put(id: string, contents: Buffer, type: string) {
    await this.run(async client => {
      // Buckets default to private. Concurrent first uploads can race to create one.
      if (!await client.bucketExists(this.bucket)) {
        try { await client.makeBucket(this.bucket, 'us-east-1'); }
        catch (error) { if (!await client.bucketExists(this.bucket)) throw error; }
      }
      await client.putObject(this.bucket, id, contents, contents.length, { 'Content-Type': type });
    });
  }

  get(id: string, size: number) {
    return this.run(async client => {
      const stream = await client.getObject(this.bucket, id);
      const parts: Buffer[] = [];
      let received = 0;
      for await (const chunk of stream) {
        received += chunk.length;
        if (received > size || received > maxBytes) throw new Error('Unexpected object size');
        parts.push(chunk);
      }
      if (received !== size) throw new Error('Incomplete object');
      return Buffer.concat(parts);
    });
  }

  remove(id: string) {
    return this.run(client => client.removeObject(this.bucket, id));
  }
}
