export const phoneNumberPattern = /\+?[0-9]{8,20}/.source;
export const phoneNumberRegex = new RegExp('^(?:' + phoneNumberPattern + ')$');
