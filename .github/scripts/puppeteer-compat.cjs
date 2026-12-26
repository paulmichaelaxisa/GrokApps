// puppeteer-core 23+ returns screenshots as Uint8Array, whose toString() ignores the
// "base64" argument. The Hop Hop flicker check calls buf.toString("base64"), so give
// Uint8Array the Buffer behaviour for base64/hex. Loaded with NODE_OPTIONS=--require.
const orig = Uint8Array.prototype.toString;
Uint8Array.prototype.toString = function (encoding, ...rest) {
  if (typeof encoding === "string" && !(this instanceof Buffer)) {
    return Buffer.from(this.buffer, this.byteOffset, this.byteLength).toString(encoding, ...rest);
  }
  return orig.call(this, encoding, ...rest);
};
