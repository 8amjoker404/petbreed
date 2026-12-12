const TRANSITIONS = {
  draft: ['pending_review', 'withdrawn'],
  pending_review: ['information_required', 'approved', 'rejected', 'suspended'],
  information_required: ['pending_review', 'withdrawn'],
  approved: ['published', 'suspended', 'withdrawn'],
  published: ['reserved', 'suspended', 'withdrawn', 'paused', 'sold'],
  paused: ['published', 'withdrawn', 'pending_review', 'sold'],
  reserved: ['published', 'purchase_pending', 'suspended'],
  purchase_pending: ['handover_pending', 'published', 'suspended'],
  handover_pending: ['transferred', 'suspended'],
  transferred: [],
  withdrawn: [],
  suspended: ['published', 'rejected', 'withdrawn'],
  rejected: ['draft'],
};

function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

module.exports = { TRANSITIONS, canTransition };
