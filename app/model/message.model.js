var mongoose = require('../../config/db.config');

const schema = mongoose.Schema({
    didforsale_reference: String,
    didforsale_sms_id: String,
    sid: String,
    number: String,
    telnyx_number: String,
    type: {
        type: String,
        enum : ['send','receive'],
        default: 'send'
    },
    datatype: {
        type: String,
        enum : ['call','message'],
        default: 'message'
    },
    isview: {
        type: String,
        enum : ['false','true'],
        default: 'false'
    },
    status: {
        type: String,
        default: null
    },
    message: String,
    media: String,
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User' 
    },
    duration: {
        type: Number,
        default: null
    },
    contact: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Contact' 
    },
    setting: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Setting' 
    },
    created_at : { type : Date, default: Date.now }
});


schema.index({ setting: 1, type: 1, didforsale_reference: 1 }, {
    unique: true, partialFilterExpression: { didforsale_reference: { $type: 'string' } }
});
module.exports = mongoose.model('Message', schema);