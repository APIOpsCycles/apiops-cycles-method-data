const major = Number(process.versions.node.split(".")[0]);

if (major < 22 || major === 23) {
  console.error(`This project requires Node.js 22 or >=24. Current version: ${process.versions.node}`);
  process.exit(1);
}
