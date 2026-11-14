const labels = {
  pending: 'Pending',
  approved: 'Accepted',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const describeSlotChangeStatus = (status, fallback) => ({
  label: labels[status] || fallback || status || 'Unknown',
  className: `is-${status || 'unknown'}`,
});
