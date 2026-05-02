const message = "Hello, world";
const promptTemplate = "Summarize this text safely";
const keyHint = "masked token";
const DOMPurify = { sanitize(value) { return value; } };
const element = { innerHTML: "" };
const html = DOMPurify.sanitize(message);
element.innerHTML = html;

module.exports = { message, promptTemplate, keyHint, html };
