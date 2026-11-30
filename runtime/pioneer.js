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
  '30': 'Dolby Atmos over Dolby Digital Plus', '31': 'Dolby Atmos over Dolby TrueHD'
};
var rates = {
  '00': '32 kHz', '01': '44.1 kHz', '02': '48 kHz', '03': '88.2 kHz',
  '04': '96 kHz', '05': '176.4 kHz', '06': '192 kHz', '32': '2.8 MHz', '33': '5.6 MHz'
};
var modes = {
  '0001': 'Stereo', '0003': 'Front Stage Surround Advance', '0006': 'Auto Surround',
  '0007': 'Direct', '0008': 'Pure Direct', '0010': 'Standard'
};

var queries = [
  ['?P', /^PWR([01])$/], ['?F', /^FN(\d{2})$/], ['?AST', /^AST(\d{4,})$/],
  ['?S', /^SR(\d{4})$/], ['?V', /^VOL(\d{3})$/], ['?M', /^MUT([01])$/]
];

function readStatus(config, callback) {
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
      var signal = values[2] || '';
      var codec = codecs[signal.slice(0, 2)];
      var rate = rates[signal.slice(2, 4)];
      finish(null, {
        on: true,
        input: values[1],
        codec: codec || null,
        audio: codec ? [codec, rate].filter(Boolean).join(' · ') : null,
        mode: values[3] ? (modes[values[3]] || 'SR' + values[3]) : null,
        volume: values[4] ? (Number(values[4]) - 161) / 2 : null,
        mute: values[5] === '0'
      });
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
      if (!reply && !(index >= 2 && /^E\d\d$/.test(lines[i]))) continue;
      if (index === 0 && reply[1] === '1') return finish(null, { on: false });
      values[index++] = reply ? reply[1] : null;
      return requestNext();
    }
  });
}

module.exports = { readStatus: readStatus };
