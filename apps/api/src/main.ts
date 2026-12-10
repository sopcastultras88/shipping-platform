import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { json } from "express";
import { ModuleLoaderService } from "./core/modules/module-loader.service";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ["error", "warn", "log"] });
  app.setGlobalPrefix("api");
  app.use(json());
  app.enableShutdownHooks();
  await app.get(ModuleLoaderService).mount(app);
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(JSON.stringify({ event: "api.started", port }));
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});