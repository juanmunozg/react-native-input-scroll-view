// react-native provides requestAnimationFrame globally, node does not.
// Backing it with setTimeout keeps it under the control of jest fake timers.
global.requestAnimationFrame = callback => setTimeout(callback, 0);
global.cancelAnimationFrame = id => clearTimeout(id);
