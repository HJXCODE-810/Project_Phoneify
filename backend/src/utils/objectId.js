const { ObjectId } = require('mongoose').Types;

function isObjectId(value) {
  return typeof value === 'string' && value.length === 24 && ObjectId.isValid(value);
}

module.exports = { isObjectId };
