import { z } from 'zod'

import { hasQuantityScale, MAX_QUANTITY } from './quantity.ts'

const roleSchema = z.enum(['SUPER_ADMIN', 'ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT'])
const orderStatusSchema = z.enum(['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'])
const quantitySchema = z.number().finite().nonnegative().max(MAX_QUANTITY).refine(hasQuantityScale, 'Quantity can have up to 3 decimal places.')
const positiveQuantitySchema = quantitySchema.min(0.001, 'Quantity must be greater than zero.')

export const loginSchema = z.object({
  email: z.email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
})

export const createUserSchema = z.object({
  name: z.string().min(2, 'Full name must be at least 2 characters.').max(60, 'Full name must be at most 60 characters.'),
  email: z.email('Please enter a valid email address.'),
  role: roleSchema,
  password: z.string().min(8, 'Password must be at least 8 characters.'),
})

export const updateUserSchema = createUserSchema.partial().omit({ password: true }).extend({
  password: z.string().min(8, 'Password must be at least 8 characters.').optional(),
  isActive: z.boolean().optional(),
})

export const resetUserPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  })

const productImageInputSchema = z.object({
  url: z.string().url('Enter an HTTP or HTTPS image URL.').refine((value) => /^https?:\/\//i.test(value), 'Enter an HTTP or HTTPS image URL.'),
  altText: z.string().trim().max(191).optional(),
})

export const createProductSchema = z.object({
  name: z.string().trim().min(1, 'Common name is required.').max(255),
  sku: z.string().trim().min(1, 'SKU is required.').max(128),
  categoryId: z.string().min(1, 'Category is required.'),
  regularPrice: z.number().finite().nonnegative().refine((value) => Number(value.toFixed(2)) === value, 'Selling price can have up to 2 decimal places.'),
  costPrice: z.number().finite().nonnegative().nullable(),
  totalQuantity: quantitySchema.min(0, 'Opening quantity cannot be negative.'),
  unitOfMeasure: z.string().trim().min(1, 'Unit of measure is required.'),
  imageUrl: z.string(),
  images: z.array(productImageInputSchema).max(8, 'Add up to 8 images.'),
  substituteProductIds: z.array(z.string()).max(20, 'Add up to 20 substitute products.').refine((ids) => new Set(ids).size === ids.length, 'Substitute products must be unique.'),
  latinName: z.string(),
  potSize: z.string(),
  height: z.string(),
  colorType: z.string(),
  variety: z.string(),
  grade: z.string(),
  supplierName: z.string(),
  published: z.boolean(),
  featured: z.boolean(),
  catalogVisibility: z.enum(['visible', 'hidden']),
})

const productNullableText = z.string().nullable()
const productJsonObjectText = z.string().superRefine((value, context) => {
  if (!value.trim()) return
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      context.addIssue({ code: 'custom', message: 'Enter a JSON object or leave blank.' })
    }
  } catch {
    context.addIssue({ code: 'custom', message: 'Enter valid JSON.' })
  }
})
const productOptionalMeasurement = (decimalPlaces: number) => z.number().finite().positive().nullable().refine(
  (value) => value === null || Number(value.toFixed(decimalPlaces)) === value,
  `Measurement can have up to ${decimalPlaces} decimal places.`,
)
const productHttpImageUrl = z.string().refine(
  (value) => value === '' || (z.url().safeParse(value).success && /^https?:\/\//i.test(value)),
  'Image URL must be a valid HTTP or HTTPS URL.',
)

export const updateProductSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  name: z.string().trim().min(1, 'Product name is required.').max(255),
  sku: z.string().trim().min(1, 'SKU is required.').max(128),
  categoryId: z.string(),
  slug: productNullableText,
  description: productNullableText,
  shortDescription: productNullableText,
  latinName: productNullableText,
  potSize: productNullableText,
  height: productNullableText,
  unitOfMeasure: productNullableText,
  shape: productNullableText,
  origin: productNullableText,
  colorType: productNullableText,
  potType: productNullableText,
  imageUrl: productHttpImageUrl,
  regularPrice: z.number().finite().nonnegative().refine((value) => Number(value.toFixed(2)) === value, 'Price can have up to 2 decimal places.'),
  salePrice: z.number().finite().nonnegative().nullable().refine((value) => value === null || Number(value.toFixed(2)) === value, 'Sale price can have up to 2 decimal places.'),
  lowStockAmount: quantitySchema.nullable(),
  backordersAllowed: z.boolean(),
  published: z.boolean(),
  featured: z.boolean(),
  catalogVisibility: z.enum(['visible', 'hidden', '__default__']),
  tags: productNullableText,
  brand: productNullableText,
  weightKg: productOptionalMeasurement(3),
  lengthCm: productOptionalMeasurement(2),
  widthCm: productOptionalMeasurement(2),
  heightCm: productOptionalMeasurement(2),
  attributesJson: productJsonObjectText,
  metaJson: productJsonObjectText,
  position: z.number().int().nullable(),
  allowReviews: z.boolean(),
  purchaseNote: productNullableText,
  shippingClass: productNullableText,
})

export const updateProductCostingSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  costPrice: z.number().finite().nonnegative().nullable(),
  sellingPrice: z.number().finite().nonnegative().nullable(),
}).strict()

export const stockAdjustmentSchema = z.object({
  delta: z.number().finite().min(-MAX_QUANTITY).max(MAX_QUANTITY).refine(hasQuantityScale, 'Quantity can have up to 3 decimal places.'),
  note: z.string().min(5, 'Note must be at least 5 characters.').optional(),
})

export const createCategorySchema = z.object({
  name: z.string().min(2, 'Category name is required.').max(50, 'Category name must be at most 50 characters.'),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
})

export const createProjectSchema = z.object({
  name: z.string().min(1, 'Project name is required.'),
  description: z.string().optional(),
})

const createRequestItemSchema = z.object({
  productId: z.string().min(1, 'Product is required.'),
  quantity: positiveQuantitySchema,
  availableQuantity: quantitySchema.optional(),
})

export const createRequestSchema = z.object({
  projectId: z.string().min(1, 'Project is required.'),
  notes: z.string().max(500, 'Notes must be 500 characters or less.').optional(),
  items: z.array(createRequestItemSchema).min(1, 'At least one item is required.'),
}).superRefine((value, ctx) => {
  const productIds = new Set<string>()
  value.items.forEach((item, index) => {
    if (productIds.has(item.productId)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', index, 'productId'], message: 'Duplicate products are not allowed.' })
    }
    productIds.add(item.productId)
    if (typeof item.availableQuantity === 'number' && item.quantity > item.availableQuantity) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', index, 'quantity'], message: 'Quantity exceeds available stock.' })
    }
  })
})

export const requestStatusActionSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  comment: z.string().optional(),
}).superRefine((value, ctx) => {
  if (value.action === 'REJECT' && (!value.comment || value.comment.trim().length < 10)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['comment'], message: 'Rejection comment must be at least 10 characters.' })
  }
})

export const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.'),
  confirmPassword: z.string().min(1, 'Please confirm your new password.'),
}).refine((value) => value.newPassword === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

export const updateOrderStatusSchema = z.object({
  status: orderStatusSchema,
})

export type LoginFormValues = z.infer<typeof loginSchema>
export type CreateUserFormValues = z.infer<typeof createUserSchema>
export type UpdateUserFormValues = z.infer<typeof updateUserSchema>
export type ResetUserPasswordFormValues = z.infer<typeof resetUserPasswordSchema>
export type CreateProductFormValues = z.infer<typeof createProductSchema>
export type UpdateProductFormValues = z.infer<typeof updateProductSchema>
export type UpdateProductCostingFormValues = z.infer<typeof updateProductCostingSchema>
export type StockAdjustmentFormValues = z.infer<typeof stockAdjustmentSchema>
export type CreateCategoryFormValues = z.infer<typeof createCategorySchema>
export type CreateProjectFormValues = z.infer<typeof createProjectSchema>
export type CreateRequestFormValues = z.infer<typeof createRequestSchema>
export type RequestStatusActionFormValues = z.infer<typeof requestStatusActionSchema>
export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>
export type UpdateOrderStatusFormValues = z.infer<typeof updateOrderStatusSchema>
