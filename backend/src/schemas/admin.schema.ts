import { z } from 'zod';

export const UpdateUserSchema = z.object({
  role: z.enum(['admin', 'sales_manager', 'procurement', 'operations']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
}).refine(data => data.role !== undefined || data.status !== undefined, {
  message: 'At least one of role or status is required',
});

export type UpdateUserPayload = z.infer<typeof UpdateUserSchema>;

// Transfer PIC: hand a PIC's records (merge) or the PIC itself (relink) to another user.
export const TransferPicSchema = z.object({
  targetProfileId: z.string().uuid('Choose the user to transfer to.'),
  mode: z.enum(['merge', 'relink']),
  // Merge only: keep both rows when the target already has the same company + contact.
  keepDuplicates: z.boolean().optional().default(false),
});

export type TransferPicPayload = z.infer<typeof TransferPicSchema>;

// Access grants: let a sales manager open another PIC's Prospects and Warm leads.
export const PicGrantSchema = z.object({
  granteeProfileId: z.string().uuid('Choose who gets access.'),
  picId: z.string().uuid('Choose whose records they can open.'),
  canEdit: z.boolean().default(false),
  // When access ends (the browser sends the end of the chosen day, local time), or null.
  expiresAt: z.string().datetime({ offset: true, message: 'Choose a valid end date.' }).nullable().optional(),
});

export type PicGrantPayload = z.infer<typeof PicGrantSchema>;

// Invite: an admin adds someone by email; they set their own password from the email link.
export const InviteUserSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254, 'That email address is too long.'),
  // Names their PIC identity. Optional; the part of the email before @ is used otherwise.
  fullName: z.string().trim().max(80, 'Keep the name under 80 characters.').optional().default(''),
  role: z.enum(['admin', 'sales_manager', 'procurement', 'operations'], { message: 'Choose a role.' }),
});

export type InviteUserPayload = z.infer<typeof InviteUserSchema>;
