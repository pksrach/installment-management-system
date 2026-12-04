import type {
  InstallmentSummary,
  ItemCategory,
  SavedInstallment,
} from './types'

export const toInstallmentSummary = (
  installment: SavedInstallment
): InstallmentSummary => {
  const paymentEntries = installment.scheduleEntries.filter(
    (entry) => entry.totalPayment > 0
  )
  return {
    id: installment.id,
    itemCategory: installment.itemCategory,
    itemDescription: installment.itemDescription,
    fullPrice: installment.fullPrice,
    totalMonths: installment.totalMonths,
    monthlyPayment: installment.monthlyPayment,
    createdAt: installment.createdAt,
    paidCount: paymentEntries.filter((entry) => entry.isPaid).length,
    remainingCount: paymentEntries.filter((entry) => !entry.isPaid).length,
  }
}

export const installmentDetailsCache = new Map<
  string,
  { installment: SavedInstallment; cachedAt: number }
>()
const pendingInstallmentDetailRequests = new Map<
  string,
  Promise<SavedInstallment>
>()
const dashboardCacheDuration = 30_000
export const selectedInstallmentStorageKey =
  'installment-management-system:selected-installment'

export const getLocalDateString = () => {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
const cachedInstallmentSummaries = new Map<
  string,
  {
    summaries: InstallmentSummary[]
    cachedAt: number
  }
>()
const pendingInstallmentSummariesRequests = new Map<
  string,
  Promise<InstallmentSummary[]>
>()
const cachedItemCategories = new Map<
  string,
  { categories: ItemCategory[]; cachedAt: number }
>()
const pendingItemCategoryRequests = new Map<string, Promise<ItemCategory[]>>()

export const getInstallmentCacheKey = (
  cacheScope: string,
  installmentId: string
) => `${cacheScope}:${installmentId}`

export const invalidateInstallmentSummariesCache = (cacheScope: string) => {
  cachedInstallmentSummaries.delete(cacheScope)
}

export const invalidateItemCategoriesCache = (cacheScope: string) => {
  cachedItemCategories.delete(cacheScope)
}

export const fetchItemCategories = async (
  cacheScope: string
): Promise<ItemCategory[]> => {
  const cached = cachedItemCategories.get(cacheScope)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.categories
  }
  const pendingRequest = pendingItemCategoryRequests.get(cacheScope)
  if (pendingRequest) return pendingRequest

  const request = (async () => {
    const response = await fetch('/api/item-categories')
    const data: unknown = await response.json()
    if (!response.ok) {
      const errorMessage =
        typeof data === 'object' &&
        data !== null &&
        'error' in data &&
        typeof data.error === 'string'
          ? data.error
          : 'Unable to load categories'
      throw new Error(errorMessage)
    }

    const categories = data as ItemCategory[]
    cachedItemCategories.set(cacheScope, {
      categories,
      cachedAt: Date.now(),
    })
    return categories
  })()
  pendingItemCategoryRequests.set(cacheScope, request)

  try {
    return await request
  } finally {
    if (pendingItemCategoryRequests.get(cacheScope) === request) {
      pendingItemCategoryRequests.delete(cacheScope)
    }
  }
}

export const cacheInstallmentDetails = (
  installment: SavedInstallment,
  cacheScope: string
) => {
  const cachedAt = Date.now()
  for (const [cacheKey, cached] of installmentDetailsCache) {
    if (cachedAt - cached.cachedAt >= dashboardCacheDuration) {
      installmentDetailsCache.delete(cacheKey)
    }
  }
  installmentDetailsCache.set(
    getInstallmentCacheKey(cacheScope, installment.id),
    {
      installment,
      cachedAt,
    }
  )
}

export const fetchInstallmentDetails = async (
  installmentId: string,
  cacheScope: string
): Promise<SavedInstallment> => {
  const cacheKey = getInstallmentCacheKey(cacheScope, installmentId)
  const cached = installmentDetailsCache.get(cacheKey)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.installment
  }
  installmentDetailsCache.delete(cacheKey)

  const pendingRequest = pendingInstallmentDetailRequests.get(cacheKey)
  if (pendingRequest) return pendingRequest

  const request = (async () => {
    const response = await fetch(
      `/api/installments/${encodeURIComponent(installmentId)}`
    )
    const responseData: unknown = await response.json()
    if (!response.ok) {
      const errorMessage =
        typeof responseData === 'object' &&
        responseData !== null &&
        'error' in responseData &&
        typeof responseData.error === 'string'
          ? responseData.error
          : 'Unable to load installment details'
      throw new Error(errorMessage)
    }

    const installment = responseData as SavedInstallment
    cacheInstallmentDetails(installment, cacheScope)
    return installment
  })()
  const trackedRequest = request.finally(() => {
    if (pendingInstallmentDetailRequests.get(cacheKey) === trackedRequest) {
      pendingInstallmentDetailRequests.delete(cacheKey)
    }
  })
  pendingInstallmentDetailRequests.set(cacheKey, trackedRequest)
  return trackedRequest
}

export const fetchInstallmentSummaries = async (
  cacheScope: string
): Promise<InstallmentSummary[]> => {
  const cached = cachedInstallmentSummaries.get(cacheScope)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.summaries
  }
  const pendingRequest = pendingInstallmentSummariesRequests.get(cacheScope)
  if (pendingRequest) {
    return pendingRequest
  }

  const request = (async () => {
    const response = await fetch('/api/installments')
    const data: unknown = await response.json()
    if (!response.ok) {
      const errorMessage =
        typeof data === 'object' &&
        data !== null &&
        'error' in data &&
        typeof data.error === 'string'
          ? data.error
          : 'Unable to load installments'
      throw new Error(errorMessage)
    }
    const summaries = data as InstallmentSummary[]
    cachedInstallmentSummaries.set(cacheScope, {
      summaries,
      cachedAt: Date.now(),
    })
    return summaries
  })()
  pendingInstallmentSummariesRequests.set(cacheScope, request)

  try {
    return await request
  } finally {
    if (pendingInstallmentSummariesRequests.get(cacheScope) === request) {
      pendingInstallmentSummariesRequests.delete(cacheScope)
    }
  }
}
