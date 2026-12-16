const UPSTREAM = "https://sougo-connect-api.avgovardhanreddy2002.workers.dev";

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  const target = new URL(UPSTREAM);
  target.pathname = incoming.pathname;
  target.search = incoming.search;

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");

  const isAuthForm = request.method === "POST"
    && ["/api/auth/login", "/api/auth/bootstrap"].includes(incoming.pathname)
    && (request.headers.get("content-type") || "").includes("application/x-www-form-urlencoded");

  const init = {
    method: request.method,
    headers,
    redirect: "manual",
    cache: "no-store"
  };
  if (isAuthForm) {
    const form = await request.formData();
    init.body = JSON.stringify(Object.fromEntries(form.entries()));
    headers.set("content-type", "application/json");
  } else if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  const upstream = await fetch(new Request(target, init));
  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete("content-length");
  responseHeaders.delete("content-encoding");
  responseHeaders.set("cache-control", "no-store, private, max-age=0");
  responseHeaders.set("cdn-cache-control", "no-store");
  responseHeaders.set("vary", "Cookie");

  // Re-issue the API session cookie for the Pages host, not workers.dev.
  const cookies = typeof upstream.headers.getSetCookie === "function"
    ? upstream.headers.getSetCookie()
    : (upstream.headers.get("set-cookie") ? [upstream.headers.get("set-cookie")] : []);
  if (cookies.length) {
    responseHeaders.delete("set-cookie");
    for (const value of cookies) {
      responseHeaders.append("set-cookie", value.replace(/;\\s*Domain=[^;]+/i, ""));
    }
  }

  if (isAuthForm && upstream.ok) {
    responseHeaders.set("location", "/");
    return new Response(null, { status: 303, headers: responseHeaders });
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders
  });
}
