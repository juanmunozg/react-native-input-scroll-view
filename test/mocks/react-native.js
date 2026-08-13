/**
 * Minimal react-native stand-in so that index.js can be unit tested in node.
 *
 * The platform is read from process.env.MOCK_PLATFORM_OS at require time, which
 * lets a test switch platforms with jest.resetModules() before requiring the
 * component again.
 */

const listeners = [];

const Platform = {
    get OS() {
        return process.env.MOCK_PLATFORM_OS === 'android' ? 'android' : 'ios';
    },
};

const Keyboard = {
    addListener(eventName, callback) {
        const listener = { eventName, callback, removed: false };
        listeners.push(listener);
        return {
            remove() {
                listener.removed = true;
            },
        };
    },

    emit(eventName, event) {
        listeners
            .filter(listener => !listener.removed && listener.eventName === eventName)
            .forEach(listener => listener.callback(event));
    },

    getListeners() {
        return listeners;
    },

    reset() {
        listeners.length = 0;
    },
};

const StyleSheet = {
    create: styles => styles,
};

module.exports = {
    Platform,
    Keyboard,
    StyleSheet,
    View: 'View',
    ScrollView: 'ScrollView',
    TextInput: 'TextInput',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
};
