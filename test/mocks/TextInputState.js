let focusedField = null;

module.exports = {
    currentlyFocusedField() {
        return focusedField;
    },

    focusTextInput(target) {
        focusedField = target;
    },

    blurTextInput() {
        focusedField = null;
    },

    reset() {
        focusedField = null;
    },
};
