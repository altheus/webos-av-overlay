'use strict';

var net = require('net');

// SC-LX59 main-zone status queries. The AST fields are the input codec and
// sampling frequency. An SR code identifies the listening mode, not the codec.
var codecs = {
  '03': 'PCM', '04': 'PCM', '05': 'Dolby Digital', '06': 'DTS',
  '07': 'DTS-ES Matrix', '08': 'DTS-ES Discrete', '09': 'DTS 96/24',
  '12': 'MPEG-2 AAC', '14': 'DSD', '16': 'Dolby Digital Plus', '17': 'Dolby TrueHD',
  '18': 'DTS Express', '19': 'DTS-HD Master Audio', '20': 'DTS-HD High Resolution',
  '21': 'DTS-HD High Resolution', '22': 'DTS-HD High Resolution', '23': 'DTS-HD High Resolution',
  '24': 'DTS-HD High Resolution', '25': 'DTS-HD High Resolution', '26': 'DTS-HD High Resolution',
  '27': 'DTS-HD Master Audio', '28': 'DSD', '29': 'Dolby Atmos',
  '30': 'Dolby Atmos over Dolby Digital Plus', '31': 'Dolby Atmos over Dolby TrueHD', '68': 'FLAC'
};
var rates = {
  '00': '32 kHz', '01': '44.1 kHz', '02': '48 kHz', '03': '88.2 kHz',
  '04': '96 kHz', '05': '176.4 kHz', '06': '192 kHz', '32': '2.8 MHz', '33': '5.6 MHz'
};
var modes = {
  '0001': 'Stereo', '0003': 'Front Stage Surround Advance', '0006': 'Auto Surround',
  '0007': 'Direct', '0008': 'Pure Direct', '0010': 'Standard',
  '0040': 'Dolby Surround', '0041': 'Extended Stereo', '0042': 'Neural:X'
};

// Selected mode (SR) and the playing mode (LM) are separate Pioneer reports.
var playingModes = {
  '010c': '2ch Straight Decode', '0110': 'Stereo', '0117': 'Dolby Surround',
  '0118': 'Extended Stereo', '1108': 'Multichannel Straight Decode', '110f': 'Dolby Surround',
  '020f': 'Front Stage Surround Advance', '0401': 'Stereo', '0405': 'Straight Decode'
};

var statusQueries = [
  ['?P', /^PWR([01])$/], ['?F', /^FN(\d{2})$/], ['?AST', /^AST(\d{4,})$/],
  ['?S', /^SR(\d{4})$/], ['?V', /^VOL(\d{3})$/], ['?M', /^MUT([01])$/],
  ['?L', /^LM([0-9a-f]{4})$/i]
];

function exchange(config, queries, accept, callback) {
  var socket = net.createConnection(config.port, config.host);
  var ended = false, buffer = '', index = 0, values = [];
  var deadline = setTimeout(function () { finish(new Error('Pioneer query timed out')); }, 1400);

  function finish(error, status) {
    if (ended) return;
    ended = true;
    clearTimeout(deadline);
    socket.destroy();
    callback(error, status);
  }

  function requestNext() {
    if (ended) return;
    if (index === queries.length) {
      finish(null, values);
      return;
    }
    socket.write(queries[index][0] + '\r');
  }

  socket.setEncoding('ascii');
  socket.on('error', finish);
  socket.on('close', function () { finish(new Error('Pioneer connection closed')); });
  socket.on('connect', requestNext);
  socket.on('data', function (chunk) {
    var lines = (buffer + chunk).split(/\r\n|\n|\r/);
    buffer = lines.pop();
    if (buffer.length > 4096) return finish(new Error('Invalid Pioneer response'));
    // A receiver can send unsolicited status lines. Accept only the reply to
    // the outstanding query, then send the next query after this batch.
    for (var i = 0; i < lines.length; i++) {
      var reply = queries[index][1].exec(lines[i]);
      if (!reply && !/^E\d\d$/.test(lines[i])) continue;
      var value = reply ? reply[1] : null;
      values[index] = value;
      var decision = accept(index++, value);
      if (decision === false) return finish(null, values);
      if (decision instanceof Error) return finish(decision);
      return requestNext();
    }
  });
}

function audioGroup(code, payload) {
  var flags = payload.slice(4, 20);
  var channels = (flags.match(/1/g) || []).length;
  // Atmos and DTS-ES have a surround presentation even if the amp
  // reports no discrete input-channel flags for the bitstream.
  if (/^(07|08|10|11|29|30|31)$/.test(code)) return 'surround';
  if (channels > 2 || /1/.test(flags.slice(3))) return 'surround';
  if (channels) return 'stereo';
  if (/^(06|17|19|2[0-7])$/.test(code)) return 'surround';
  if (/^(03|04)$/.test(code)) return 'stereo';
  return null;
}

// Input and main-zone output channel flags have different layouts in AST.
var inputChannels = [
  'L', 'C', 'R', 'SL', 'SR', 'SBL', 'SBC', 'SBR', 'LFE',
  'FHL', 'FHR', 'FWL', 'FWR', 'XL', 'XC', 'XR'
];
var outputChannels = [
  'L', 'C', 'R', 'SL', 'SR', 'SBL', 'SBC', 'SBR', 'SW',
  'FHL', 'FHR', 'FWL', 'FWR', 'TML', 'TMR', 'TRL', 'TRR', 'SW2'
];

function channelLayout(signal, offset, positions) {
  var bits = signal.slice(offset, offset + positions.length);
  var channels = bits.length === positions.length && /^[01]+$/.test(bits) ?
    positions.filter(function (channel, i) { return bits.charAt(i) === '1'; }) : [];
  var subs = channels.filter(function (channel) { return /^(LFE|SW2?)$/.test(channel); }).length;
  var heights = channels.filter(function (channel) { return /^(FH|TM|TR)[LR]$/.test(channel); }).length;
  var speakers = channels.length - subs;
  // An unclassified input flag may also represent matrix information.
  var known = channels.length && !channels.some(function (channel) { return /^X/.test(channel); });
  return {
    channels: channels,
    subs: subs,
    speakers: speakers,
    notation: known ? (speakers - heights) + '.' + subs + (heights ? '.' + heights : '') : null
  };
}

function speakerStatus(signal, codec) {
  var input = channelLayout(signal, 4, inputChannels);
  var output = channelLayout(signal, 25, outputChannels);
  var inputLabel = input.notation || (/^Dolby Atmos\b/.test(codec || '') ? 'Atmos' : 'Input layout unknown');
  return {
    inputChannels: input.channels,
    channels: output.channels,
    speakerCount: output.speakers,
    subwooferCount: output.subs,
    inputLayout: input.notation,
    outputLayout: output.notation,
    text: input.notation || output.notation ?
      inputLabel + ' → ' + (output.notation || 'Output layout unknown') : null
  };
}

function readStatus(config, callback) {
  exchange(config, statusQueries, function (index, value) {
    if (index === 0) return value === '0';
    if (index === 1 && value === null) return new Error('Pioneer input was unavailable');
  }, function (error, values) {
    if (error) return callback(error);
    if (values[0] !== '0') return callback(null, { on: false });
    var signal = values[2] || '';
    var code = signal.slice(0, 2);
    var codec = codecs[code];
    var rate = rates[signal.slice(2, 4)];
    callback(null, {
      on: true,
      input: values[1],
      codec: codec || null,
      audioGroup: codec && rate ? audioGroup(code, signal) : null,
      audio: codec ? [codec, rate].filter(Boolean).join(' · ') : null,
      modeCode: values[3],
      playingMode: playingModes[String(values[6]).toLowerCase()] || null,
      mode: values[3] ? (modes[values[3]] || 'SR' + values[3]) : null,
      volume: values[4] ? (Number(values[4]) - 161) / 2 : null,
      mute: values[5] === '0',
      speakers: speakerStatus(signal, codec)
    });
  });
}

function selectMode(config, input, mode, callback) {
  if (!Object.prototype.hasOwnProperty.call(modes, mode)) return callback(new Error('Unknown Pioneer mode'));
  exchange(config, [statusQueries[0], statusQueries[1], [mode + 'SR', /^SR(\d{4})$/]], function (index, value) {
    if (index === 0 && value !== '0') return new Error('Pioneer is in standby');
    if (index === 1 && value !== input) return new Error('Pioneer input changed');
    if (index === 2 && value !== mode) return new Error('Pioneer did not confirm ' + modes[mode]);
  }, function (error) { callback(error || null); });
}

var codecNames = Object.keys(codecs).map(function (key) { return codecs[key]; });
module.exports = {
  readStatus: readStatus,
  selectMode: selectMode,
  modes: Object.freeze(modes),
  codecs: codecNames.filter(function (name, i) { return codecNames.indexOf(name) === i; })
};
