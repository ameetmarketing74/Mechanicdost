export const STATUS: Record<string, [string, 'good' | 'warn' | 'bad' | 'quiet']> = {
  matching: ['Finding a mechanic', 'warn'], no_supply: ['No mechanic found', 'bad'], accepted: ['Accepted', 'good'], en_route: ['On the way', 'good'], arrived: ['Checking the fault', 'good'],
  estimate_sent: ['Waiting for approval', 'warn'], estimate_approved: ['Approved', 'good'], repairing: ['Repairing', 'good'], work_done: ['Customer checking', 'warn'], completed: ['Payment due', 'warn'],
  paid: ['Paid', 'quiet'], closed: ['Closed', 'quiet'], cancelled: ['Cancelled', 'quiet'], tow_required: ['Tow needed', 'bad'],
};
export const CLASSES: Record<string, string> = { lcv: 'Small, up to 7.5 t', icv: 'Medium, 7.5–12 t', mcv: 'Large, 12–18.5 t', hcv: 'Heavy, above 18.5 t', trailer: 'Trailer' };
export const MAKES = ['Tata', 'Ashok Leyland', 'BharatBenz', 'Eicher', 'Mahindra', 'Volvo', 'Scania', 'Other'];
export const DOCUMENTS: Record<string, string> = { pan: 'PAN card', driving_licence: 'Driving licence', voter_id: 'Voter ID', address_proof: 'Address proof', reference: 'Reference letter' };
export const ID_CHECK: Record<string, [string, 'good' | 'warn' | 'bad' | 'quiet']> = { approved: ['ID checked', 'good'], pending: ['Documents waiting', 'warn'], refused: ['Refused', 'bad'], not_submitted: ['No documents', 'quiet'] };
export const DISPUTE: Record<string, string> = { same_fault: 'Same fault came back', wrong_bill: 'Wrong bill', behaviour: 'Behaviour', payment: 'Not paid', other: 'Other' };
export const REPORT: Record<string, string> = { abuse: 'Abusive or insulting', threat: 'Threat', sexual: 'Sexual content', fraud: 'Fraud or cheating', spam: 'Spam or advertising', other: 'Something else' };
export const EVENTS: Record<string, string> = {
  created: 'Help requested', wave_started: 'Alerted nearby mechanics', accepted: 'Mechanic accepted', en_route: 'Mechanic set off', late: 'Mechanic running late', search_restarted: 'Search started again', no_supply: 'No mechanic found',
  arrived: 'Mechanic arrived', estimate_sent: 'Estimate sent', estimate_approved: 'Estimate approved', estimate_rejected: 'Estimate rejected', repairing: 'Repair started', work_done: 'Repair finished', completed: 'Customer confirmed the work',
  payment_sent: 'Customer paid', payment_received: 'Mechanic confirmed payment', cancelled: 'Cancelled', tow_required: 'Tow chosen', dispute_opened: 'Complaint made', check_in: 'Safety check-in', emergency: 'EMERGENCY reported', location_changed: 'Location changed',
  payment_online: 'Paid online', payment_refunded: 'Online payment refunded', online_extra: 'Extra online payment, needs a check',
  bill_created: 'Bill made', bill_changed: 'Bill changed', bill_sent: 'Bill sent to the owner',
  eway_6h: 'E-way bill reminder, 6 hours', eway_2h: 'E-way bill reminder, 2 hours',
};
export const METHOD: Record<string, string> = { upi: 'UPI', cash: 'cash', online: 'Cashfree' };
export const SENT_AS: Record<string, string> = { pay: 'Sent to owner to pay', refund: 'Driver asked owner to pay back', record: 'Sent to owner for records' };
export const PAPERS: Record<string, string> = { rc: 'Registration (RC)', insurance: 'Insurance', fitness: 'Fitness certificate', pollution: 'Pollution (PUC)', permit: 'Permit', road_tax: 'Road tax' };
export const FLAGS: Record<string, string> = { repeat_cancel: 'Often cancels', weak_location: 'Weak location', mock_location: 'Fake location app' };
export const MEDIA: Record<string, string> = { fault_photo: 'Fault', voice_note: 'Voice', before: 'Before', after: 'After', part: 'Part', part_bill: 'Bill', old_part: 'Old part', diagnosis: 'Diagnosis', evidence: 'Evidence' };
export const ROLES: Record<string, string> = { admin: 'Admin', dispatcher: 'Dispatcher', verifier: 'Verifier', finance: 'Finance', sales: 'Sales' };
