const fs = require('fs');
const path = require('path');
const Phone = require('../models/Phone');

async function listPhones(req, res, next) {
  try {
    const phones = await Phone.find({ isAvailable: true }).sort({ createdAt: -1 });
    return res.json({ phones });
  } catch (err) {
    return next(err);
  }
}

exports.uploadId = async (req, res) => {
  try {
    const { idNumber } = req.body;
    const filePath = req.file.path;

    // Save the file path and ID number to the database
    const phone = await Phone.findById(req.user.phoneId); // Assuming user is linked to a phone
    phone.idVerification = { idNumber, filePath };
    await phone.save();

    res.status(200).json({ message: 'ID uploaded successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to upload ID' });
  }
};

exports.getUploadedIds = async (req, res) => {
  try {
    const phones = await Phone.find({}, 'idVerification');
    res.status(200).json(phones);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch IDs' });
  }
};

module.exports = {
  listPhones,
  uploadId: exports.uploadId,
  getUploadedIds: exports.getUploadedIds,
};
