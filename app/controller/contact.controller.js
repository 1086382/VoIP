const Contact = require('../model/contact.model');
const { contactNumber } = require('../../shared/contact-number.mjs');

function fields(row) {
    const number = contactNumber(row?.number);
    if (!number || typeof row.first_name !== 'string' || !row.first_name.trim()) return null;
    const { last_name = '', note = '' } = row;
    if (typeof last_name !== 'string' || typeof note !== 'string') return null;
    return { first_name: row.first_name.trim(), last_name: last_name.trim(), number, note };
}

// Serialize the check and write for concurrent requests in this app process.
const pending = new Map();
function writeContact(action) {
    return async (req, res) => {
        const user = req.user.id;
        const previous = pending.get(user) || Promise.resolve();
        const current = previous.then(async () => {
            const contacts = await Contact.find({ user });
            await action(req.body, res, user, contacts);
        }).catch(() => res.status(400).json({ status: false, message: 'Unable to save contacts. Refresh and retry.' }));
        pending.set(user, current);
        await current;
        if (pending.get(user) === current) pending.delete(user);
    };
}

exports.getOne = async (req, res) => {
    try {
        const number = contactNumber(req.body.number);
        const contacts = await Contact.find({ user: req.user.id });
        const data = number && contacts.find(c => contactNumber(c.number) === number);
        res.json({ status: true, data: data || null });
    } catch {
        res.status(400).json({ status: false, message: 'Unable to find contact.' });
    }
};

function saveOne(edit) {
    return writeContact(async (body, res, user, contacts) => {
        const values = fields(body);
        if (!values) return res.status(400).json({message: 'Enter a first name and valid phone number.'});
        const selected = edit && contacts.find(c => c.id === body.contact_id);
        if (edit && !selected) return res.status(404).json({message: 'Contact not found!'});
        if (contacts.some(c => c !== selected && contactNumber(c.number) === values.number)) {
            return res.status(400).json({message: 'Number already exists!'});
        }
        if (!edit && contacts.length >= 500) {
            return res.status(400).json({message: 'Cannot have more than 500 contacts!'});
        }
        const contact = selected || new Contact({ user });
        contact.set(values);
        await contact.save();
        res.json({status: true, message: 'Contact saved!', data: contact});
    });
}

exports.create = saveOne(false);
exports.update = saveOne(true);

exports.multipleUpload = writeContact(async (body, res, user, contacts) => {
    if (!Array.isArray(body.contacts) || !body.contacts.length) {
        return res.status(400).json({message: 'Select a CSV with contact records.'});
    }
    const known = new Set(contacts.map(c => contactNumber(c.number)));
    const counts = { imported: 0, invalid: 0, duplicate: 0, overLimit: 0 };
    const additions = [];
    for (const row of body.contacts) {
        const values = fields(row);
        if (!values) counts.invalid++;
        else if (known.has(values.number)) counts.duplicate++;
        else if (contacts.length + additions.length >= 500) counts.overLimit++;
        else {
            known.add(values.number);
            additions.push({ user, ...values });
        }
    }
    if (additions.length) counts.imported = (await Contact.insertMany(additions)).length;
    res.json({ status: true, data: counts });
});

exports.getAllContact = async (req, res) => {
    try{
        var contacts = await Contact.find({user: {$eq: req.user.id}}).collation({locale: "en" }).sort({first_name: 1});
        res.send({status:true, message:'Contact data!', data:contacts});
    }catch(error){
        res.status(400).json({status:'false',message:'something is wrong'});
    }
};

exports.delete = async (req, res) => {
    try{
        // Scope the delete to the authenticated user, otherwise any logged-in
        // user could delete another user's contact by passing its id.
        var deleteContact = await Contact.deleteOne({_id: { $eq: req.body.contact_id}, user: { $eq: req.user.id } })
        if(deleteContact.deletedCount){
            res.send({status:true, message:'Contact deleted successfully!', data:deleteContact});
        }else{
            res.status(404).json({status:'false',message:'Contact not found!'});
        }
    }catch(error){
        res.status(400).json({status:'false',message:'something is wrong'});
    }
};
