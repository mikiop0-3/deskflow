"use client";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileImage, Paperclip, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { dateTime, type Attachment } from "@/lib/types";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { ErrorState, Feedback, LoadingState, Pagination } from "./shared";

function fileError(file: File) {
  if (!file.size || file.size > 5 * 1024 * 1024)
    return "Choose a non-empty screenshot up to 5 MiB.";
  if (
    !(file.type === "image/png" && /\.png$/i.test(file.name)) &&
    !(file.type === "image/jpeg" && /\.jpe?g$/i.test(file.name))
  )
    return "Choose a PNG or JPEG screenshot.";
}

export function TicketAttachments({ ticketId }: { ticketId: string }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [page, setPage] = useState(1);
  const issue = file && fileError(file);
  const screenshots = useQuery({
    queryKey: ["attachments", ticketId, page],
    queryFn: () => api.attachments(ticketId, page),
  });
  const upload = useMutation({
    mutationFn: (chosen: File) => api.upload(ticketId, chosen),
    onSuccess: async () => {
      setFile(undefined);
      if (input.current) input.current.value = "";
      setPage(1);
      await client.invalidateQueries({ queryKey: ["attachments", ticketId] });
    },
  });
  const download = useMutation({
    mutationFn: async (item: Attachment) => {
      const blob = await api.download(ticketId, item.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = item.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });

  return (
    <Card className="gap-4 p-6 shadow-none">
      <h2 className="flex items-center gap-2 font-semibold">
        <Paperclip className="size-4 text-indigo-600" />
        Screenshots
      </h2>
      {screenshots.isPending ? (
        <LoadingState label="Loading screenshots" />
      ) : screenshots.isError ? (
        <ErrorState error={screenshots.error} retry={() => screenshots.refetch()} />
      ) : screenshots.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No screenshots attached yet.</p>
      ) : (
        <div>
          <ul className="divide-y">
            {screenshots.data.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <FileImage className="size-5 shrink-0 text-indigo-600" />
                <div className="min-w-0 flex-1">
                  <p className="break-all text-sm font-medium">{item.filename}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    {Math.ceil(item.sizeBytes / 1024)} KiB · {item.uploadedBy.name} · {dateTime(item.createdAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Download ${item.filename}`}
                  disabled={download.isPending}
                  onClick={() => download.mutate(item)}
                >
                  <Download className="size-4" />
                  <span className="hidden sm:inline">Download</span>
                </Button>
              </li>
            ))}
          </ul>
          {screenshots.data.totalPages > 1 && (
            <Pagination {...screenshots.data} label="screenshots" onPage={setPage} />
          )}
        </div>
      )}
      <Feedback error={download.error} />
      <form
        className="space-y-3 border-t pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (file && !issue && !upload.isPending) upload.mutate(file);
        }}
      >
        <p id="screenshot-help" className="text-xs leading-5 text-muted-foreground">
          PNG or JPEG up to 5 MiB and 24 megapixels. Remove passwords and private information before sharing.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={input}
            type="file"
            aria-label="Choose screenshot"
            aria-describedby="screenshot-help"
            accept="image/png,image/jpeg"
            disabled={upload.isPending}
            className="min-w-0 max-w-full flex-1 basis-52 text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:bg-indigo-50 file:px-3 file:py-2 file:font-medium file:text-indigo-700"
            onChange={(event) => {
              upload.reset();
              setFile(event.target.files?.[0]);
            }}
          />
          <Button type="submit" disabled={!file || !!issue || upload.isPending}>
            <Upload className="size-4" />
            {upload.isPending ? "Uploading…" : "Attach screenshot"}
          </Button>
        </div>
        <Feedback
          error={issue ? new Error(issue) : upload.error}
          success={upload.isSuccess ? "Screenshot attached." : undefined}
        />
      </form>
    </Card>
  );
}
