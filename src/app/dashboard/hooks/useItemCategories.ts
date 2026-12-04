'use client'

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import {
  cacheInstallmentDetails,
  fetchItemCategories,
  invalidateInstallmentSummariesCache,
  invalidateItemCategoriesCache,
  installmentDetailsCache,
} from '../data'
import type {
  InstallmentSummary,
  ItemCategory,
  PendingConfirmation,
  SavedInstallment,
} from '../types'

type UseItemCategoriesOptions = {
  cacheScope: string
  setItemCategory: Dispatch<SetStateAction<string>>
  setSavedInstallments: Dispatch<SetStateAction<InstallmentSummary[]>>
  setSelectedInstallment: Dispatch<SetStateAction<SavedInstallment | null>>
  setConfirmation: Dispatch<SetStateAction<PendingConfirmation | null>>
}

export default function useItemCategories({
  cacheScope,
  setItemCategory,
  setSavedInstallments,
  setSelectedInstallment,
  setConfirmation,
}: UseItemCategoriesOptions) {
  const [categories, setCategories] = useState<ItemCategory[]>([])
  const [categoryToAdd, setCategoryToAdd] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [categoryMessage, setCategoryMessage] = useState('')
  const [categoryLoading, setCategoryLoading] = useState(true)
  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(
    null
  )
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  )
  const [editedCategoryName, setEditedCategoryName] = useState('')
  const [busyCategoryId, setBusyCategoryId] = useState<string | null>(null)
  const draggedCategoryId = useRef<string | null>(null)

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const data = await fetchItemCategories(cacheScope)
        setCategories(data)
        setItemCategory((current) =>
          data.some((category) => category.name === current)
            ? current
            : (data[0]?.name ?? '')
        )
      } catch (error) {
        setCategoryError(
          error instanceof Error ? error.message : 'Unable to load categories'
        )
      } finally {
        setCategoryLoading(false)
      }
    }

    void loadCategories()
  }, [cacheScope, setItemCategory])

  const reorderCategories = async (targetId: string) => {
    const sourceId = draggedCategoryId.current
    const sourceIndex = categories.findIndex(
      (category) => category.id === sourceId
    )
    const targetIndex = categories.findIndex(
      (category) => category.id === targetId
    )
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) {
      return
    }

    const previousCategories = categories
    const reordered = [...categories]
    const [draggedCategory] = reordered.splice(sourceIndex, 1)
    reordered.splice(targetIndex, 0, draggedCategory)
    const orderedCategories = reordered.map((category, sortOrder) => ({
      ...category,
      sortOrder,
    }))

    setCategories(orderedCategories)
    setCategoryError('')
    setCategoryMessage('')
    try {
      const response = await fetch('/api/item-categories/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryIds: orderedCategories.map((category) => category.id),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to save category order')
      }
      invalidateItemCategoriesCache(cacheScope)
      setCategoryMessage('Category order saved.')
    } catch (error) {
      setCategories(previousCategories)
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to save category order'
      )
    } finally {
      draggedCategoryId.current = null
      setDragOverCategoryId(null)
    }
  }

  const addCategory = async () => {
    setCategoryError('')
    setCategoryMessage('')
    try {
      const response = await fetch('/api/item-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: categoryToAdd }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to add category')
      }
      invalidateItemCategoriesCache(cacheScope)
      setCategories((current) =>
        [...current, data].sort((a, b) => a.sortOrder - b.sortOrder)
      )
      setItemCategory(data.name)
      setCategoryToAdd('')
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to add category'
      )
    }
  }

  const startEditingCategory = (category: ItemCategory) => {
    setCategoryError('')
    setCategoryMessage('')
    setEditingCategoryId(category.id)
    setEditedCategoryName(category.name)
  }

  const saveCategoryUpdate = async (category: ItemCategory, name: string) => {
    setBusyCategoryId(category.id)
    setCategoryError('')
    setCategoryMessage('')
    try {
      const response = await fetch(
        `/api/item-categories/${encodeURIComponent(category.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        }
      )
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to update category')
      }

      invalidateInstallmentSummariesCache(cacheScope)
      invalidateItemCategoriesCache(cacheScope)
      setCategories((current) =>
        current.map((item) =>
          item.id === category.id
            ? {
                ...item,
                name: data.name,
                planCount: data.updatedPlanCount,
              }
            : item
        )
      )
      setSavedInstallments((current) =>
        current.map((installment) =>
          installment.itemCategory === category.name
            ? { ...installment, itemCategory: data.name }
            : installment
        )
      )
      for (const [cacheKey, cached] of installmentDetailsCache) {
        if (!cacheKey.startsWith(`${cacheScope}:`)) continue
        if (cached.installment.itemCategory === category.name) {
          cacheInstallmentDetails(
            { ...cached.installment, itemCategory: data.name },
            cacheScope
          )
        }
      }
      setSelectedInstallment((current) =>
        current?.itemCategory === category.name
          ? { ...current, itemCategory: data.name }
          : current
      )
      setItemCategory((current) =>
        current === category.name ? data.name : current
      )
      setCategoryMessage(
        data.updatedPlanCount > 0
          ? `Category updated. ${data.updatedPlanCount} saved installment plan(s) were updated too.`
          : 'Category updated.'
      )
      setEditingCategoryId(null)
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to update category'
      )
    } finally {
      setBusyCategoryId(null)
    }
  }

  const updateCategory = (category: ItemCategory) => {
    const name = editedCategoryName.trim()
    if (name === category.name) {
      setEditingCategoryId(null)
      setCategoryMessage('No category changes to save.')
      return
    }

    setConfirmation({
      title: 'Confirm category update',
      message: `Save "${category.name}" as "${name}"? ${category.planCount} existing installment plan(s) will also be updated.`,
      confirmLabel: 'Save changes',
      variant: 'primary',
      onCancel: () => setCategoryMessage('Category update canceled.'),
      onConfirm: () => {
        void saveCategoryUpdate(category, name)
      },
    })
  }

  const performCategoryDelete = async (
    category: ItemCategory,
    confirmUsed: boolean
  ) => {
    setBusyCategoryId(category.id)
    setCategoryError('')
    setCategoryMessage('')
    try {
      const url = `/api/item-categories/${encodeURIComponent(category.id)}`
      const response = await fetch(
        confirmUsed ? `${url}?confirmUsed=true` : url,
        { method: 'DELETE' }
      )
      const data = await response.json()

      if (response.status === 409 && data.confirmationRequired) {
        setConfirmation({
          title: 'Category is in use',
          message: `${data.error} Existing installment plans will keep "${category.name}" as their saved category.`,
          confirmLabel: 'Delete category',
          variant: 'danger',
          onCancel: () => setCategoryMessage('Category deletion canceled.'),
          onConfirm: () => {
            void performCategoryDelete(category, true)
          },
        })
        return
      }

      if (!response.ok) {
        throw new Error(data.error || 'Unable to delete category')
      }

      invalidateItemCategoriesCache(cacheScope)
      const remainingCategories = categories.filter(
        (item) => item.id !== category.id
      )
      setCategories(remainingCategories)
      setItemCategory((current) =>
        current === category.name
          ? (remainingCategories[0]?.name ?? '')
          : current
      )
      setCategoryMessage(
        data.planCount > 0
          ? `Category deleted. ${data.planCount} existing plan(s) still show "${category.name}" in saved history.`
          : 'Category deleted.'
      )
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to delete category'
      )
    } finally {
      setBusyCategoryId(null)
    }
  }

  const deleteCategory = (category: ItemCategory) => {
    const message =
      category.planCount > 0
        ? `This category is used by ${category.planCount} installment plan(s). Existing plans will keep "${category.name}" as their saved category.`
        : `Delete the "${category.name}" category?`

    setConfirmation({
      title: 'Confirm category deletion',
      message,
      confirmLabel: 'Delete category',
      variant: 'danger',
      onCancel: () => setCategoryMessage('Category deletion canceled.'),
      onConfirm: () => {
        void performCategoryDelete(category, category.planCount > 0)
      },
    })
  }

  return {
    categories,
    setCategories,
    draggedCategoryId,
    categoryToAdd,
    setCategoryToAdd,
    categoryError,
    categoryMessage,
    categoryLoading,
    dragOverCategoryId,
    setDragOverCategoryId,
    editingCategoryId,
    setEditingCategoryId,
    editedCategoryName,
    setEditedCategoryName,
    busyCategoryId,
    reorderCategories,
    addCategory,
    startEditingCategory,
    updateCategory,
    deleteCategory,
  }
}
