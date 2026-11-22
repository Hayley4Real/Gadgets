const fs = require('fs');
const path = require('path');
const { initialState, normalize } = require('./model');

class Store {
  constructor(file) {
    this.file = file;
    this.state = this.load();
  }

  load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return initialState();
      throw err;
    }
    try {
      return normalize(JSON.parse(text));
    } catch {
      const bad = `${this.file}.bad-${Date.now()}`;
      try { fs.renameSync(this.file, bad); } catch { /* keep a fresh state */ }
      return initialState();
    }
  }

  save(state) {
    this.state = state;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    try { fs.chmodSync(this.file, 0o600); } catch { /* some hosts have no Unix mode bits */ }
  }
}

module.exports = { Store };
