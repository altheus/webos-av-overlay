'use strict';

var assert = require('assert');
var net = require('net');
var modes = require('../runtime/mode-changes')();
var pioneer = require('../runtime/pioneer');
var rules = require('../runtime/pioneer-rules');

assert.strictEqual(modes.sample(['SDR', 'PCM', 'Stereo']), false);
assert.strictEqual(modes.sample(['SDR', 'PCM', 'Stereo']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'PCM', 'Stereo']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Auto Surround']), false);
assert.strictEqual(modes.sample(['Dolby Vision', 'TrueHD', 'Auto Surround']), true);
assert.deepStrictEqual(modes.changes()[1], { before: 'PCM', after: 'TrueHD' });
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
  '?S': 'SR0006', '?V': 'VOL092', '?M': 'MUT1', '?L': 'LM0405', '0003SR': 'SR0003'
};
var modeCommands = 0;
var server = net.createServer(function (socket) {
  var buffer = '';
  socket.setEncoding('ascii');
  socket.on('data', function (chunk) {
    buffer += chunk;
    if (!buffer.endsWith('\r')) return;
    var reply = replies[buffer.trim()];
    buffer = '';
    assert.ok(reply, 'only expected commands are sent');
    if (reply === 'SR0003') modeCommands++;
    socket.write('Z2F99\r\n' + reply.slice(0, 2));
    setImmediate(function () { socket.write(reply.slice(2) + '\r\n'); });
  });
});
async function checkLayouts(config) {
  var readStatus = require('util').promisify(pioneer.readStatus);
  var fixtures = [
    { code: '0502', input: '1111100010000000', output: '111111010000011000', expected: '5.1 → 7.0.2' },
    { code: '0302', input: '1010000000000000', output: '101000001000000000', expected: '2.0 → 2.1' },
    { code: '3002', input: '0000000000000000', output: '111111010000011000', expected: 'Atmos → 7.0.2' },
    { code: '3002', input: '1111100010000000', output: '111111010000011000', expected: '5.1 → 7.0.2' },
    { code: '0302', input: '1010000000000100', output: '101000000000000000', expected: 'Input layout unknown → 2.0' }
  ];
  for (var i = 0; i < fixtures.length; i++) {
    var fixture = fixtures[i];
    replies['?AST'] = 'AST' + fixture.code + fixture.input + '00000' + fixture.output;
    var reading = await readStatus(config);
    assert.strictEqual(reading.speakers.text, fixture.expected);
  }
}

server.listen(0, '127.0.0.1', function () {
  var config = { host: '127.0.0.1', port: server.address().port };
  pioneer.readStatus(config, function (error, reading) {
    assert.ifError(error);
    assert.deepStrictEqual(reading, {
      on: true, input: '25', codec: 'Dolby Atmos over Dolby TrueHD', audioGroup: 'surround',
      audio: 'Dolby Atmos over Dolby TrueHD · 48 kHz', modeCode: '0006', mode: 'Auto Surround', playingMode: 'Straight Decode', volume: -34.5, mute: false,
      speakers: { inputChannels: [], channels: ['L', 'C', 'R', 'SL', 'SR', 'SBL', 'SBR'], speakerCount: 7, subwooferCount: 0,
        inputLayout: null, outputLayout: '7.0', text: 'Atmos → 7.0' }
    });
    replies['?P'] = 'PWR1';
    pioneer.readStatus(config, function (standbyError, standby) {
      assert.ifError(standbyError);
      assert.deepStrictEqual(standby, { on: false });
      replies['?P'] = 'PWR0';
      pioneer.selectMode(config, '06', '0003', function (changedInputError) {
        assert(/input changed/.test(changedInputError.message));
        assert.strictEqual(modeCommands, 0);
        pioneer.selectMode(config, '25', '0003', function (modeError) {
          assert.ifError(modeError);
          assert.strictEqual(modeCommands, 1);
          checkLayouts(config).then(function () {
            server.close();
            console.log('Shield mode changes, Pioneer status, channel layouts and mode commands passed');
          }, function (error) {
            server.close();
            console.error(error);
            process.exitCode = 1;
          });
        });
      });
    });
  });
});

var config = rules.validate({ enabled: true, rules: [
  { input: '*', tvInput: '', audio: 'stereo', mode: '0003' },
  { input: '*', tvInput: '', audio: 'surround', mode: '0006' },
  { input: '25', tvInput: '', audio: 'stereo', mode: '0010' },
  { input: '06', tvInput: 'HDMI 3', audio: 'any', mode: '0006' },
  { input: '53', tvInput: '', audio: 'any', mode: '0003' },
  { input: '25', tvInput: '', audio: 'codec:Dolby TrueHD', mode: '0007' }
] }).value;
var controller = rules.create();
var stereo = { on: true, input: '25', audioGroup: 'stereo', codec: 'PCM', modeCode: '0006' };
var surround = { on: true, input: '25', audioGroup: 'surround', codec: 'Dolby TrueHD', modeCode: '0006' };
assert.strictEqual(rules.matchingRule(config.rules, stereo, 'HDMI 1').mode, '0010');
assert.strictEqual(rules.matchingRule(config.rules, surround, 'HDMI 1').mode, '0007');
assert.strictEqual(rules.matchingRule(config.rules, Object.assign({}, stereo, { input: '06' }), 'HDMI 3').mode, '0006');
assert.strictEqual(rules.matchingRule(config.rules, Object.assign({}, surround, { input: '53' }), '').mode, '0003');
assert.strictEqual(controller.observe(config, stereo, 'HDMI 1', 0), null);
assert.strictEqual(controller.observe(config, stereo, 'HDMI 1', 14999), null);
assert.strictEqual(controller.observe(config, stereo, 'HDMI 1', 15000), '0010');
assert.strictEqual(controller.observe(config, Object.assign({}, stereo, { modeCode: '0010' }), 'HDMI 1', 16000), null);
assert.strictEqual(controller.observe(config, stereo, 'HDMI 1', 17000), null);
assert.strictEqual(controller.observe(config, surround, 'HDMI 1', 18000), null);
assert.strictEqual(controller.observe(config, surround, 'HDMI 1', 21000), '0007');
assert.strictEqual(controller.observe(config, surround, 'HDMI 1', 23000), '0007');
assert.strictEqual(controller.observe(config, surround, 'HDMI 1', 25000), null);

var exact = rules.validate({ enabled: true, rules: [
  { input: '25', tvInput: '', audio: 'codec:PCM', mode: '0010' },
  { input: '25', tvInput: '', audio: 'codec:PCM', layout: '2.0', mode: '0007' },
  { input: '25', tvInput: '', audio: 'codec:PCM', layout: '5.1', mode: '0006' }
] }).value;
assert.strictEqual(exact.rules[0].layout, '');
assert.strictEqual(rules.matchingRule(exact.rules, Object.assign({}, stereo, {
  speakers: { inputLayout: '2.0', outputLayout: '7.0.2' }
}), 'HDMI 1').mode, '0007');
assert.strictEqual(rules.matchingRule(exact.rules, Object.assign({}, stereo, {
  speakers: { inputLayout: '5.1', outputLayout: '7.0.2' }
}), 'HDMI 1').mode, '0006');
assert.strictEqual(rules.matchingRule(exact.rules, Object.assign({}, stereo, {
  speakers: { inputLayout: null, outputLayout: '2.0' }
}), 'HDMI 1').mode, '0010');
assert(rules.validate({ enabled: true, rules: [exact.rules[1], exact.rules[1]] }).error);
assert(rules.validate({ enabled: true, rules: [Object.assign({}, exact.rules[1], {layout:'Atmos'})] }).error);
