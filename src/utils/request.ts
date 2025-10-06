import { ProxyAgent } from "undici";
import { UnifiedChatRequest } from "../types/llm";
import { appendFileSync } from "fs";

export function sendUnifiedRequest(
  url: URL | string,
  request: UnifiedChatRequest,
  config: any,
  logger?: any,
  context: any
): Promise<Response> {
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (config.headers) {
    Object.entries(config.headers).forEach(([key, value]) => {
      if (value) {
        headers.set(key, value as string);
      }
    });
  }
  let combinedSignal: AbortSignal;
  const timeoutSignal = AbortSignal.timeout(config.TIMEOUT ?? 60 * 1000 * 60);

  if (config.signal) {
    const controller = new AbortController();
    const abortHandler = () => controller.abort();
    config.signal.addEventListener("abort", abortHandler);
    timeoutSignal.addEventListener("abort", abortHandler);
    combinedSignal = controller.signal;
  } else {
    combinedSignal = timeoutSignal;
  }

  const fetchOptions: RequestInit = {
    method: "POST",
    headers: headers,
    body: JSON.stringify(request),
    signal: combinedSignal,
  };

  if (config.httpsProxy) {
    (fetchOptions as any).dispatcher = new ProxyAgent(
      new URL(config.httpsProxy).toString()
    );
  }
  logger?.debug(
    {
      reqId: context.req.id,
      request: fetchOptions,
      headers: Object.fromEntries(headers.entries()),
      requestUrl: typeof url === "string" ? url : url.toString(),
      useProxy: config.httpsProxy,
    },
    "final request"
  );

  // Log the actual request being sent to model API
  try {
    // Truncate base64 data for readable logging
    const truncateBase64 = (obj: any, maxLength = 100): any => {
      if (typeof obj === 'string' && obj.length > maxLength * 2) {
        // Check if it's a data URL (e.g., data:image/png;base64,...)
        const dataUrlMatch = obj.match(/^(data:image\/[^;]+;base64,)(.+)$/);
        if (dataUrlMatch) {
          const header = dataUrlMatch[1];
          const base64Data = dataUrlMatch[2];
          if (base64Data.length > maxLength * 2) {
            return `${header}${base64Data.substring(0, maxLength)}...[${base64Data.length - maxLength * 2} chars]...${base64Data.substring(base64Data.length - maxLength)}`;
          }
        }
        // Check if it looks like pure base64
        if (/^[A-Za-z0-9+/=]+$/.test(obj.substring(0, 100))) {
          return `${obj.substring(0, maxLength)}...[${obj.length - maxLength * 2} chars]...${obj.substring(obj.length - maxLength)}`;
        }
      }
      if (Array.isArray(obj)) {
        return obj.map(item => truncateBase64(item, maxLength));
      }
      if (obj && typeof obj === 'object') {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
          result[key] = truncateBase64(value, maxLength);
        }
        return result;
      }
      return obj;
    };

    const logEntry = {
      timestamp: new Date().toISOString(),
      topic: "SENDING_TO_MODEL_API",
      url: typeof url === "string" ? url : url.toString(),
      method: "POST",
      headers: Object.fromEntries(headers.entries()),
      body: truncateBase64(request),
    };
    appendFileSync(process.env.HOME + "/tmp/ccr_server.log", JSON.stringify(logEntry) + "\n");
  } catch (err) {
    // Silently ignore logging errors
  }

  return fetch(typeof url === "string" ? url : url.toString(), fetchOptions);
}
