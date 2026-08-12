const defaultFrontendOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:3002",
] as const;

export function allowedHttpMethods(): string[] {
  return ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
}

export function allowedFrontendOrigins(frontendOrigin: string | undefined): string[] {
  const configuredOrigins = frontendOrigin
    ?.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return configuredOrigins && configuredOrigins.length > 0 ? configuredOrigins : [...defaultFrontendOrigins];
}
