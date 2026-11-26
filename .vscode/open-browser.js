// Abre la aplicación en el navegador predeterminado, normal y sin depurador: Google rechaza el inicio de sesión en navegadores lanzados con automatización.
const { exec } = require('node:child_process');

const url = process.argv[2] ?? 'http://localhost:4202';
const command = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
exec(command, (error) => {
  if (error) console.error(`No se pudo abrir el navegador: ${error.message}`);
});
