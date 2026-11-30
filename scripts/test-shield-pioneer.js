'use strict';

var assert = require('assert');
var net = require('net');
var modes = require('../runtime/mode-changes')();
var pioneer = require('../runtime/pioneer');

assert.strictEqual(modes.sample(['SDR', 'PCM', 'Stereo']), false);
assert.strictEqual(modes.sample(['SDR', 'PCM', 'Stereo']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'PCM', 'Stereo']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Auto Surround']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Auto Surround']), true);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Auto Surround']), false);
assert.strictEqual(modes.sample(['Dolby Vision', null, null]), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Auto Surround']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Auto Surround']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Direct']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Direct']), true);
modes.reset();
assert.strictEqual(modes.sample(['HDR10', 'PCM', 'Stereo']), false);
assert.strictEqual(modes.sample(['HDR10', 'PCM', 'Stereo']), false);

var replies = {
  '?P': 'PWR0', '?F': 'FN25', '?AST': 'AST3102000000000000000000000111111010000000000020000000990',
  '?S': 'SR0006', '?V': 'VOL092', '?M': 'MUT1'
};
var server = net.createServer(function (socket) {
  var buffer = '';
  socket.setEncoding('ascii');
  socket.on('data', function (chunk) {
    buffer += chunk;
    if (!buffer.endsWith('\r')) return;
    var reply = replies[buffer.trim()];
    buffer = '';
    assert.ok(reply, 'only known read-only commands are sent');
    socket.write('Z2F99\r\n' + reply.slice(0, 2));
    setImmediate(function () { socket.write(reply.slice(2) + '\r\n'); });
  });
});
server.listen(0, '127.0.0.1', function () {
  var config = { host: '127.0.0.1', port: server.address().port };
  pioneer.readStatus(config, function (error, reading) {
    assert.ifError(error);
    assert.deepStrictEqual(reading, {
      on: true, input: '25', codec: 'Dolby Atmos over Dolby TrueHD',
      audio: 'Dolby Atmos over Dolby TrueHD · 48 kHz', mode: 'Auto Surround', volume: -34.5, mute: false
    });
    replies['?P'] = 'PWR1';
    pioneer.readStatus(config, function (standbyError, standby) {
      assert.ifError(standbyError);
      assert.deepStrictEqual(standby, { on: false });
      server.close();
      console.log('Shield mode changes and Pioneer status queries passed');
    });
  });
});
