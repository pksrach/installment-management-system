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
const restoredDashboardCacheDuration = 30 * 60_000
const dashboardCacheStoragePrefix =
  'installment-management-system:dashboard-cache'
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

const getDashboardCacheStorageKey = (
  kind: string,
  cacheScope: string,
  itemId?: string
) =>
  `${dashboardCacheStoragePrefix}:${kind}:${encodeURIComponent(cacheScope)}${
    itemId ? `:${encodeURIComponent(itemId)}` : ''
  }`

const removeStoredDashboardCache = (key: string) => {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(key)
  } catch (error) {
    console.warn('Unable to clear dashboard session cache', error)
  }
}

const removeStoredDashboardCachesWithPrefix = (prefix: string) => {
  if (typeof window === 'undefined') return
  try {
    const keys: string[] = []
    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index)
      if (key?.startsWith(prefix)) keys.push(key)
    }
    keys.forEach((key) => window.sessionStorage.removeItem(key))
  } catch (error) {
    console.warn('Unable to clear dashboard session cache', error)
  }
}

export const clearDashboardSessionCache = () => {
  removeStoredDashboardCachesWithPrefix(`${dashboardCacheStoragePrefix}:`)
}

const readStoredDashboardCache = <T>(key: string) => {
  if (typeof window === 'undefined') return null
  let serialized: string | null
  try {
    serialized = window.sessionStorage.getItem(key)
  } catch (error) {
    console.warn('Unable to read dashboard session cache', error)
    return null
  }
  if (!serialized) return null

  try {
    const cached: unknown = JSON.parse(serialized)
    if (
      typeof cached !== 'object' ||
      cached === null ||
      !('cachedAt' in cached) ||
      typeof cached.cachedAt !== 'number' ||
      !('value' in cached)
    ) {
      removeStoredDashboardCache(key)
      return null
    }

    if (
      Date.now() - cached.cachedAt >= restoredDashboardCacheDuration ||
      cached.cachedAt > Date.now()
    ) {
      removeStoredDashboardCache(key)
      return null
    }

    return {
      value: cached.value as T,
      cachedAt: cached.cachedAt,
    }
  } catch (error) {
    console.warn('Unable to parse dashboard session cache', error)
    removeStoredDashboardCache(key)
    return null
  }
}

const writeStoredDashboardCache = <T>(
  key: string,
  value: T,
  cachedAt: number
) => {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ value, cachedAt }))
  } catch (error) {
    console.warn('Unable to store dashboard session cache', error)
  }
}

export const getInstallmentCacheKey = (
  cacheScope: string,
  installmentId: string
) => `${cacheScope}:${installmentId}`

export const invalidateInstallmentSummariesCache = (cacheScope: string) => {
  cachedInstallmentSummaries.delete(cacheScope)
  removeStoredDashboardCache(
    getDashboardCacheStorageKey('summaries', cacheScope)
  )
}

export const invalidateItemCategoriesCache = (cacheScope: string) => {
  cachedItemCategories.delete(cacheScope)
  removeStoredDashboardCache(
    getDashboardCacheStorageKey('categories', cacheScope)
  )
}

export const invalidateInstallmentDetailsCache = (
  cacheScope: string,
  installmentId?: string
) => {
  if (installmentId) {
    installmentDetailsCache.delete(
      getInstallmentCacheKey(cacheScope, installmentId)
    )
    removeStoredDashboardCache(
      getDashboardCacheStorageKey('installment', cacheScope, installmentId)
    )
    return
  }

  const cacheKeyPrefix = `${cacheScope}:`
  for (const cacheKey of installmentDetailsCache.keys()) {
    if (cacheKey.startsWith(cacheKeyPrefix)) {
      installmentDetailsCache.delete(cacheKey)
    }
  }
  removeStoredDashboardCachesWithPrefix(
    `${getDashboardCacheStorageKey('installment', cacheScope)}:`
  )
}

export const fetchItemCategories = async (
  cacheScope: string
): Promise<ItemCategory[]> => {
  const storageKey = getDashboardCacheStorageKey('categories', cacheScope)
  const cached = cachedItemCategories.get(cacheScope)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.categories
  }
  if (cached) cachedItemCategories.delete(cacheScope)
  const pendingRequest = pendingItemCategoryRequests.get(cacheScope)
  if (pendingRequest) return pendingRequest
  const restored = readStoredDashboardCache<ItemCategory[]>(storageKey)
  if (restored) {
    cachedItemCategories.set(cacheScope, {
      categories: restored.value,
      cachedAt: restored.cachedAt,
    })
    return restored.value
  }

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
    const cachedAt = Date.now()
    cachedItemCategories.set(cacheScope, {
      categories,
      cachedAt,
    })
    writeStoredDashboardCache(storageKey, categories, cachedAt)
    return categories
  })()
  const trackedRequest = request.finally(() => {
    if (pendingItemCategoryRequests.get(cacheScope) === trackedRequest) {
      pendingItemCategoryRequests.delete(cacheScope)
    }
  })
  pendingItemCategoryRequests.set(cacheScope, trackedRequest)
  return trackedRequest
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
  writeStoredDashboardCache(
    getDashboardCacheStorageKey('installment', cacheScope, installment.id),
    installment,
    cachedAt
  )
}

export const fetchInstallmentDetails = async (
  installmentId: string,
  cacheScope: string
): Promise<SavedInstallment> => {
  const cacheKey = getInstallmentCacheKey(cacheScope, installmentId)
  const storageKey = getDashboardCacheStorageKey(
    'installment',
    cacheScope,
    installmentId
  )
  const cached = installmentDetailsCache.get(cacheKey)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.installment
  }
  installmentDetailsCache.delete(cacheKey)

  const pendingRequest = pendingInstallmentDetailRequests.get(cacheKey)
  if (pendingRequest) return pendingRequest
  const restored = readStoredDashboardCache<SavedInstallment>(storageKey)
  if (restored) {
    installmentDetailsCache.set(cacheKey, {
      installment: restored.value,
      cachedAt: restored.cachedAt,
    })
    return restored.value
  }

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
  const storageKey = getDashboardCacheStorageKey('summaries', cacheScope)
  const cached = cachedInstallmentSummaries.get(cacheScope)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.summaries
  }
  if (cached) cachedInstallmentSummaries.delete(cacheScope)
  const pendingRequest = pendingInstallmentSummariesRequests.get(cacheScope)
  if (pendingRequest) {
    return pendingRequest
  }
  const restored = readStoredDashboardCache<InstallmentSummary[]>(storageKey)
  if (restored) {
    cachedInstallmentSummaries.set(cacheScope, {
      summaries: restored.value,
      cachedAt: restored.cachedAt,
    })
    return restored.value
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
    const cachedAt = Date.now()
    cachedInstallmentSummaries.set(cacheScope, {
      summaries,
      cachedAt,
    })
    writeStoredDashboardCache(storageKey, summaries, cachedAt)
    return summaries
  })()
  const trackedRequest = request.finally(() => {
    if (
      pendingInstallmentSummariesRequests.get(cacheScope) === trackedRequest
    ) {
      pendingInstallmentSummariesRequests.delete(cacheScope)
    }
  })
  pendingInstallmentSummariesRequests.set(cacheScope, trackedRequest)
  return trackedRequest
}
