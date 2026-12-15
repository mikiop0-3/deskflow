import { NextRequest, NextResponse } from "next/server";

export function origin() {
  const value = process.env.APP_ORIGIN;
  if (!value || new URL(value).origin !== value)
    throw new Error("Configure APP_ORIGIN as one exact origin.");
  return value;
}
export const cookieName = () =>
  origin().startsWith("https:")
    ? "__Host-deskflow_session"
    : "deskflow_session";
const uuid = "[0-9a-fA-F-]{36}";
const attachments = new RegExp(`^tickets/${uuid}/attachments$`);
const download = new RegExp(`^tickets/${uuid}/attachments/${uuid}$`);
export function allowed(path: string, method: string) {
  const routes: Record<string, RegExp[]> = {
    GET: [
      /^(users\/me|auth\/me|users|categories|tickets|tickets\/agents|dashboard)$/,
      new RegExp(`^tickets/${uuid}(/comments|/history)?$`),
      attachments,
      download,
    ],
    POST: [
      /^auth\/(login|register|logout)$/,
      /^tickets$/,
      new RegExp(`^tickets/${uuid}/comments$`),
      attachments,
    ],
    PATCH: [
      new RegExp(`^tickets/${uuid}$`),
      new RegExp(`^users/${uuid}/role$`),
    ],
  };
  return routes[method]?.some((pattern) => pattern.test(path)) ?? false;
}
function reply(message: string, status: number) {
  return NextResponse.json(
    { statusCode: status, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
function setSession(response: NextResponse, token: string, maxAge: number) {
  response.cookies.set(cookieName(), token, {
    httpOnly: true,
    secure: origin().startsWith("https:"),
    sameSite: "strict",
    path: "/",
    maxAge,
  });
}
export async function proxy(request: NextRequest, path: string[]) {
  const route = path.join("/");
  const method = request.method;
  if (!allowed(route, method)) return reply("Endpoint not found.", 404);
  if (
    method !== "GET" &&
    (request.headers.get("origin") !== origin() ||
      request.headers.get("x-deskflow-request") !== "1" ||
      ![null, "same-origin"].includes(request.headers.get("sec-fetch-site")))
  )
    return reply("Request origin could not be verified.", 403);
  const token = request.cookies.get(cookieName())?.value;
  const publicRoute = route === "auth/login" || route === "auth/register";
  if (!publicRoute && !token)
    return reply("Your session has expired. Please sign in.", 401);
  const upload = method === "POST" && attachments.test(route);
  const contentType = request.headers.get("content-type") ?? "";
  let body: string | Uint8Array<ArrayBuffer> | undefined;
  if (method !== "GET" && route !== "auth/logout") {
    if (upload && !/^multipart\/form-data;\s*boundary=/i.test(contentType))
      return reply("Multipart screenshot required.", 415);
    if (!upload && !contentType.startsWith("application/json"))
      return reply("JSON body required.", 415);
    // Allow bounded multipart framing overhead only on this route. Nest limits the file itself.
    const limit = upload ? 5 * 1024 * 1024 + 16384 : 128 * 1024;
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (!reader) return reply("Request body required.", 400);
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        return reply("Request is too large.", 413);
      }
      chunks.push(value);
    }
    if (upload) {
      body = Buffer.concat(chunks);
    } else {
      body = Buffer.concat(chunks).toString("utf8");
      try {
        JSON.parse(body);
      } catch {
        return reply("Invalid JSON body.", 400);
      }
    }
  }
  const base = process.env.API_INTERNAL_URL;
  if (!base) return reply("Service temporarily unavailable.", 503);
  try {
    // Fixed destination and route allowlist: never forward browser-supplied hosts/auth headers.
    const upstream = await fetch(
      `${base}/api/${route}${request.nextUrl.search}`,
      {
        method,
        headers: {
          "Content-Type": upload ? contentType : "application/json",
          ...(token && !publicRoute
            ? { Authorization: `Bearer ${token}` }
            : {}),
        },
        body,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(upload ? 30000 : 10000),
      },
    );
    if (download.test(route) && upstream.ok) {
      const type = upstream.headers.get("content-type");
      if (type !== "image/jpeg" && type !== "image/png")
        return reply("Invalid screenshot response.", 502);
      return new NextResponse(upstream.body, {
        headers: {
          "Content-Type": type,
          "Content-Disposition": "attachment",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (route === "auth/login" && upstream.ok) {
      const data = await upstream.json();
      if (
        typeof data.accessToken !== "string" ||
        !Number.isInteger(data.expiresIn) ||
        data.expiresIn < 1 ||
        data.expiresIn > 3600
      )
        return reply("Invalid authentication response.", 502);
      const response = NextResponse.json(
        { authenticated: true },
        { headers: { "Cache-Control": "no-store" } },
      );
      setSession(response, data.accessToken, data.expiresIn);
      return response;
    }
    const response = new NextResponse(
      upstream.status === 204 ? null : await upstream.text(),
      {
        status: upstream.status,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          ...(upstream.headers.get("retry-after")
            ? { "Retry-After": upstream.headers.get("retry-after")! }
            : {}),
        },
      },
    );
    // On logout failure retain the cookie: the user can retry actual Redis revocation.
    if (upstream.status === 401 || (route === "auth/logout" && upstream.ok))
      setSession(response, "", 0);
    return response;
  } catch {
    return reply(
      "The service is temporarily unavailable. Please try again.",
      503,
    );
  }
}
