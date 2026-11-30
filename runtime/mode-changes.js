'use strict';

// Two matching observations establish a reading. Collect changes to all fields
// before displaying them so a transition can update the video and amp together.
module.exports = function modeChanges() {
  var previous = [];
  var shown = [];

  function reset() {
    previous = [];
    shown = [];
  }

  function sample(values) {
    var settling = values.some(function (value, i) { return value && value !== previous[i]; });
    previous = values;
    if (settling) return false;

    var changed = false;
    values.forEach(function (value, i) {
      if (!value) return;
      if (shown[i] && shown[i] !== value) changed = true;
      shown[i] = value;
    });
    return changed;
  }

  return { reset: reset, sample: sample };
};
