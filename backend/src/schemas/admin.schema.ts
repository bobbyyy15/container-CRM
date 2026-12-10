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
