import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import helmet from "helmet";
import type { Request, Response, NextFunction } from "express";
import { Errors, Envelope } from "./http";
import { env } from "../config/env";
export function setupApp(app: INestApplication) {
  app.use(helmet());
  // Trust only local development clients and the explicitly configured proxy origin.
  const allowedOrigins = new Set([
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8081",
    "http://127.0.0.1:8081",
    `http://localhost:${env.port}`,
    `http://127.0.0.1:${env.port}`,
  ]);
  if (env.publicOrigin) allowedOrigins.add(env.publicOrigin);
  const publicHost = env.publicOrigin ? new URL(env.publicOrigin).host : null;
  app.use((req: Request, res: Response, next: NextFunction) => {
    // Match the actual Host authority, never a URL or caller-controlled forwarded header.
    const host = req.headers.host?.toLowerCase() || "";
    const allowedHost = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host) || host === publicHost;
    const origin = req.headers.origin;
    if (!allowedHost || (origin !== undefined && !allowedOrigins.has(origin))) {
      res.status(403).json({
        code: "LOCAL_ONLY",
        message: "Local requests only",
        data: null,
      });
      return;
    }
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization,Accept-Language,X-Request-ID",
      );
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
    }
    next();
  });
  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalInterceptors(new Envelope());
  app.useGlobalFilters(new Errors());
}
