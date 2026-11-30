'use strict';

var protocol = require('./pioneer.js');

var inputs = {
  '00': 'Phono', '01': 'CD', '02': 'Tuner', '04': 'DVD', '05': 'TV ARC', '06': 'SAT/CBL',
  '12': 'Multi Channel In', '13': 'USB-DAC', '15': 'DVR/BDR', '17': 'iPod/USB',
  '19': 'HDMI 1', '20': 'HDMI 2', '21': 'HDMI 3', '22': 'HDMI 4', '23': 'HDMI 5',
  '24': 'HDMI 6', '25': 'BD', '33': 'Bluetooth Audio', '34': 'HDMI 7/MHL',
  '38': 'Internet Radio', '41': 'Pandora', '44': 'Media Server', '45': 'Favourites',
  '46': 'AirPlay', '47': 'Network audio', '53': 'Spotify'
};
var tvInputs = ['', 'HDMI 1', 'HDMI 2', 'HDMI 3', 'HDMI 4', 'Live TV', 'LG TV apps'];
var audioChoices = ['any', 'stereo', 'surround'].concat(protocol.codecs.map(function (codec) { return 'codec:' + codec; }));

function validate(config) {
  if (!config || typeof config.enabled !== 'boolean' || !Array.isArray(config.rules) || config.rules.length > 50) {
    return { error: 'Invalid Pioneer listening mode settings' };
  }
  var rules = [], seen = new Set();
  for (var i = 0; i < config.rules.length; i++) {
    var rule = config.rules[i];
    if (!rule || typeof rule.input !== 'string' || !/^(\*|\d{2})$/.test(rule.input) ||
        tvInputs.indexOf(rule.tvInput) < 0 || audioChoices.indexOf(rule.audio) < 0 ||
        !Object.prototype.hasOwnProperty.call(protocol.modes, rule.mode)) {
      return { error: 'Choose an input, audio condition and listening mode for rule ' + (i + 1) };
    }
    var key = JSON.stringify([rule.input, rule.tvInput, rule.audio]);
    if (seen.has(key)) return { error: 'Rules cannot share the same inputs and audio condition' };
    seen.add(key);
    rules.push({ input: rule.input, tvInput: rule.tvInput, audio: rule.audio, mode: rule.mode });
  }
  return { value: { enabled: config.enabled, rules: rules } };
}

function matchingRule(rules, amp, tvInput) {
  var match = null, best = -1;
  rules.forEach(function (rule) {
    if (rule.input !== '*' && rule.input !== amp.input) return;
    if (rule.tvInput && rule.tvInput !== tvInput) return;
    if (rule.audio !== 'any' && rule.audio !== amp.audioGroup && rule.audio !== 'codec:' + amp.codec) return;
    var rank = (rule.tvInput ? 8 : 0) + (rule.input === '*' ? 0 : 4) +
      (rule.audio.slice(0, 6) === 'codec:' ? 2 : (rule.audio === 'any' ? 0 : 1));
    if (rank > best) { best = rank; match = rule; }
  });
  return match;
}

function create() {
  var candidate = null, applied = null, sourceAt = 0, source = null;
  function reset() { candidate = applied = source = null; }

  function observe(config, amp, tvInput, now) {
    if (!config.enabled || !amp || !amp.on) {
      if (!config.enabled || amp) reset();
      else candidate = null;
      return null;
    }
    if (source !== amp.input) { source = amp.input; sourceAt = now; }
    var rule = matchingRule(config.rules, amp, tvInput);
    if (!rule && !amp.audioGroup) { candidate = null; return null; }
    var key = JSON.stringify([amp.input, rule]);
    if (!candidate || candidate.key !== key) candidate = { key: key, since: now, attempts: 0 };
    var wait = rule && rule.audio !== 'any' ? (amp.audioGroup === 'stereo' ? 15000 : 3000) : 6000;
    if (now - sourceAt < 6000 || now - candidate.since < wait || applied === key) return null;
    if (!rule || amp.modeCode === rule.mode) { applied = key; return null; }
    if (!amp.modeCode || candidate.attempts >= 2) return null;
    candidate.attempts++;
    return rule.mode;
  }

  return { observe: observe, reset: reset };
}

module.exports = { inputs: inputs, tvInputs: tvInputs, audioChoices: audioChoices, validate: validate, matchingRule: matchingRule, create: create };
