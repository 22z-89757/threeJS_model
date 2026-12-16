// Small Node adapters for Three.js' browser-compatible exporter and loader.
import './png-textures.mjs';

if (!globalThis.FileReader) {
  globalThis.FileReader = class {
    result = null;
    error = null;
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((value) => {
        this.result = value;
        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      }).catch((error) => { this.error = error; this.onerror?.(error); });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((value) => {
        this.result = `data:${blob.type};base64,${Buffer.from(value).toString('base64')}`;
        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      }).catch((error) => { this.error = error; this.onerror?.(error); });
    }
  };
}
if (!globalThis.ProgressEvent) {
  globalThis.ProgressEvent = class extends Event {
    constructor(type, options = {}) { super(type); Object.assign(this, options); }
  };
}
