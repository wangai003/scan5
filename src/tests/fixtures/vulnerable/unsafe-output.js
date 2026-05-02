const modelResponse = "<script>alert('xss')</script>";
const element = { innerHTML: "" };
element.innerHTML = modelResponse;
eval(modelResponse);

module.exports = { modelResponse, element };
