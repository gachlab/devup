import net from 'node:net';

const port = 39101;
const server = net.createServer(socket => {
  socket.on('error', () => {});
  socket.end('ok\n');
});
server.listen(port, () => {
  console.log(`api listening on ${port}`);
  // Longer than a narrow logs pane, so a layout that lets one line set the
  // row width shows up as a wrapped sidebar instead of a clipped log.
  for (let i = 1; i <= 20; i++) console.log(`api tick ${i}`);
  console.log(`api payload ${'x'.repeat(160)}`);
  console.log('api warn slow');
  console.log('api error boom');
  // Delay the heartbeat so the first layout frames still show the boot lines.
  setTimeout(() => {
    let n = 0;
    setInterval(() => {
      n += 1;
      console.log(`api beat ${n}`);
    }, 400);
  }, 4000);
});
process.on('SIGTERM', () => { server.close(); process.exit(0); });
