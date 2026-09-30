import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { ConfigService } from './core/config.service';
import { StandaloneSession } from './core/session';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideAppInitializer(async () => {
      const config = inject(ConfigService);
      const session = inject(StandaloneSession);
      await config.load();
      await session.restore();
    }),
  ],
};
