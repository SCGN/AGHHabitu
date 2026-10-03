import { VERSION } from '@angular/core';
import rxjsPackage from 'rxjs/package.json';
import federationPackage from '@angular-architects/native-federation/package.json';
import manifest from '../../../public/manifest.json';
import { ConfigService } from './config.service';

const major = (version: string) => Number(/(\d+)/.exec(version)?.[1]);

/** El host decide federación o iframe con este manifiesto: debe decir la verdad sobre lo que está instalado. */
describe('manifest.json (lo lee el host en su sondeo de salud)', () => {
  it('declara las versiones mayores realmente instaladas (sustituye a check:platform)', () => {
    expect(major(manifest.angular)).toBe(Number(VERSION.major));
    expect(major(manifest.rxjs)).toBe(major(rxjsPackage.version));
    expect(major(manifest.nativeFederation)).toBe(major(federationPackage.version));
  });

  it('se identifica con la clave de la app', () => {
    expect(manifest.appKey).toBe(new ConfigService().config().appKey);
  });
});
