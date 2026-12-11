import net from 'node:net';

/**
 * Refuses to start an SDR Playwright server on a port that another process
 * already owns. Without this guard a foreign application (for example another
 * project's Docker container) can satisfy Playwright's readiness URL and be
 * tested as if it were SDR.
 */
const port = Number(process.argv[2]);

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  console.error(`E2E port guard: invalid port "${process.argv[2] ?? ''}".`);
  process.exit(1);
}

function assertFree(host) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();

    server.once('error', (error) => {
      reject(error);
    });
    server.listen({ port, host, exclusive: true }, () => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });
}

for (const host of ['127.0.0.1', '::1']) {
  try {
    await assertFree(host);
  } catch (error) {
    if (
      host === '::1' &&
      (error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT')
    ) {
      continue;
    }

    console.error(
      `E2E port guard: ${host}:${port} is already in use (${error.code ?? 'unknown'}). ` +
        'Refusing to use another application as the SDR test server.',
    );
    process.exit(1);
  }
}

process.stdout.write(`E2E port guard: ${port} is free.\n`);
