'use strict';

// Two matching observations establish a reading. Collect changes to all fields
// before displaying them so a transition can update the video and amp together.
module.exports = function modeChanges() {
  var previous = [];
  var shown = [];
  var changes = [];

  function reset() {
    previous = [];
    shown = [];
    changes = [];
  }

  function sample(values) {
    changes = [];
    var settling = values.some(function (value, i) { return value && value !== previous[i]; });
    previous = values;
    if (settling) return false;

    values.forEach(function (value, i) {
      if (!value) return;
      if (shown[i] && shown[i] !== value) changes[i] = { before: shown[i], after: value };
      shown[i] = value;
    });
    return changes.length > 0;
  }

  return { reset: reset, sample: sample, changes: function () { return changes; } };
};
