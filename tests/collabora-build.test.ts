/** @module tests/collabora-build — enforce offline cross-build prerequisites. */
import { expect, test } from 'bun:test';

const script = await Bun.file(new URL('../shared/build-collabora.sh', import.meta.url)).text();

test('the extracted engine is configured for WASM before compiling', () => {
  expect(script).toContain('configure-collabora-openssl.sh');
  expect(script.indexOf('configure-collabora-openssl.sh')).toBeLessThan(script.indexOf('DO_FETCH_TARBALLS='));
  expect(script).toContain('--disable-fetch-external');
  expect(script).toContain('--with-lo-sourcedir="$engine"');
  expect(script).toContain('--with-lo-builddir="$engine"');
  expect(script).toContain('npm_config_offline=true');
  expect(script).not.toContain('--with-wasm-fallback');
  expect(script).not.toContain('|| true');
});
