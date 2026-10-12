import test from 'node:test';
import assert from 'node:assert/strict';
import { connectTicker } from '../lib/ticker-connection.mjs';
test('recursive socket errors schedule one reconnect instead of crashing the operator', () => {
  const sockets = [],
    timers = [];
  class Socket extends EventTarget {
    closes = 0;
    close() {
      this.closes++;
      this.dispatchEvent(new Event('error'));
      this.dispatchEvent(new Event('close'));
    }
  }
  const stop = connectTicker({
    createSocket: () => {
      const s = new Socket();
      sockets.push(s);
      return s;
    },
    onOpen: () => {},
    onMessage: () => {},
    schedule: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    cancel: () => {},
  });
  sockets[0].dispatchEvent(new Event('error'));
  assert.equal(sockets[0].closes, 1);
  assert.equal(timers.length, 1);
  timers[0]();
  assert.equal(sockets.length, 2);
  stop();
  assert.equal(timers.length, 1, 'stopping must not reconnect');
});
