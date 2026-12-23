import ch1 from '../assets/ch1.jpg'
import ch2 from '../assets/ch2.jpg'
import ch3 from '../assets/ch3.jpg'
import kebda1 from '../assets/kebda1.jpg'
import kebda2 from '../assets/kebda2.jpg'
import kebda3 from '../assets/kebda3.jpg'
import kebda4 from '../assets/kebda4.jpg'
import pizza1 from '../assets/pizza1.jpg'
import pizza2 from '../assets/pizza2.jpg'
import pizza3 from '../assets/pizza3.jpg'
import pizza4 from '../assets/pizza4.jpg'
import pizza5 from '../assets/pizza5.jpg'
import pizza6 from '../assets/pizza6.jpg'
import pizza7 from '../assets/pizza7.jpg'
import pizza8 from '../assets/pizza8.jpg'
import pizza9 from '../assets/pizza9.jpg'
import pizza10 from '../assets/pizza10.jpg'
import pizza11 from '../assets/pizza11.jpg'
import pizza12 from '../assets/pizza12.jpg'
import pizza13 from '../assets/pizza13.jpg'
import pizza14 from '../assets/pizza14.jpg'
import pizza15 from '../assets/pizza15.jpg'
import pizza16 from '../assets/pizza16.jpg'
import pizza17 from '../assets/pizza17.jpg'
import pizza18 from '../assets/pizza18.jpg'
import sh1 from '../assets/sh1.jpg'
import sh2 from '../assets/sh2.jpg'
import sh3 from '../assets/sh3.jpg'
import sh4 from '../assets/sh4.jpg'
import sh5 from '../assets/sh5.jpg'
import sh6 from '../assets/sh6.jpg'
import sh7 from '../assets/sh7.jpg'
import sh8 from '../assets/sh8.jpg'
import sh9 from '../assets/sh9.jpg'

const CHICKEN_IMAGES = [ch1, ch2, ch3]
const KEBDA_IMAGES = [kebda1, kebda2, kebda3, kebda4]
const SHAWARMA_IMAGES = [sh1, sh2, sh3, sh4, sh5, sh6, sh7, sh8, sh9]
const PIZZA_IMAGES = [
  pizza1,
  pizza2,
  pizza3,
  pizza4,
  pizza5,
  pizza6,
  pizza7,
  pizza8,
  pizza9,
  pizza10,
  pizza11,
  pizza12,
  pizza13,
  pizza14,
  pizza15,
  pizza16,
  pizza17,
  pizza18,
]

const ALL_FOOD_IMAGES = [
  ...SHAWARMA_IMAGES,
  ...CHICKEN_IMAGES,
  ...KEBDA_IMAGES,
  ...PIZZA_IMAGES,
]

// Keyword groups. Order matters: the first match wins.
const FOOD_GROUPS = [
  {
    images: PIZZA_IMAGES,
    keywords: ['pizza', 'pasta', 'italian', 'italiano', 'lasagna', 'risotto'],
  },
  {
    images: KEBDA_IMAGES,
    keywords: [
      'kebda',
      'liver',
      'sausage',
      'koshary',
      'koshari',
      'falafel',
      'foul',
      'hawawshi',
      'egyptian',
      'street food',
    ],
  },
  {
    images: SHAWARMA_IMAGES,
    keywords: [
      'shawarma',
      'shwarma',
      'syrian',
      'wrap',
      'sandwich',
      'roll',
      'kofta',
      'bbq',
    ],
  },
  {
    images: CHICKEN_IMAGES,
    keywords: [
      'chicken',
      'burger',
      'broast',
      'fried',
      'crispy',
      'roast',
      'grill',
      'grilled',
      'nugget',
      'tawook',
    ],
  },
]

export const HERO_IMAGE = ch1

export const CATEGORY_IMAGES = {
  'Kebda & Sandwiches': kebda1,
  Shawarma: sh2,
  Burgers: ch2,
  Chicken: ch1,
  Pizza: pizza2,
  'Koshary & Egyptian Food': sh3,
  'Fast Food': ch3,
  'All Restaurants': sh5,
}

export function hashString(value) {
  const text = String(value ?? '')
  let hash = 2166136261

  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }

  return hash >>> 0
}

function pickFromPool(images, seed) {
  if (!Array.isArray(images) || images.length === 0) return ''
  return images[hashString(seed) % images.length]
}

function joinText(parts) {
  return parts
    .filter((part) => part !== undefined && part !== null && part !== '')
    .map((part) => String(part))
    .join(' ')
    .toLowerCase()
}

// True when a backend URL has the http(s) form and is not a known placeholder.
export function isUsableRemoteImage(value) {
  if (typeof value !== 'string') return false

  const trimmed = value.trim()
  if (!/^https?:\/\//i.test(trimmed)) return false

  return !/(example\.com|placeholder|placehold\.|dummyimage|noimage|no-image|image-not-found)/i.test(
    trimmed
  )
}

export function getFoodFallbackImage(descriptor = {}) {
  const text = joinText([
    descriptor.name,
    descriptor.category,
    descriptor.description,
    descriptor.tags,
  ])

  let images = ALL_FOOD_IMAGES

  for (const group of FOOD_GROUPS) {
    if (group.keywords.some((keyword) => text.includes(keyword))) {
      images = group.images
      break
    }
  }

  const seed = descriptor.id || descriptor.name || text || 'fill-the-tank'
  return pickFromPool(images, seed)
}

function findRemoteImage(record, fields) {
  for (const field of fields) {
    const value = record?.[field]
    if (isUsableRemoteImage(value)) return value.trim()
  }
  return ''
}

// Returns the image for a restaurant card or banner.
// Tries the backend cover/logo first and falls back to a local food photo.
export function getRestaurantImage(restaurant, fallbackDescriptor = {}) {
  const record =
    restaurant && typeof restaurant === 'object' ? restaurant : {}

  const fallback = getFoodFallbackImage({
    id: record._id || record.id || fallbackDescriptor.id,
    name: fallbackDescriptor.name || record.name,
    category:
      fallbackDescriptor.category || record.category || record.foodType,
    description: fallbackDescriptor.description || record.description,
    tags: fallbackDescriptor.tags || record.tags,
  })

  const remote = findRemoteImage(record, [
    'coverImageUrl',
    'coverImage',
    'coverUrl',
    'logoUrl',
    'logo',
    'imageUrl',
    'image',
  ])

  return {
    src: remote || fallback,
    fallback,
    hasRemote: Boolean(remote),
  }
}

// Returns the image for a menu item, combo, cart line, or order line.
export function getMenuItemImage(item, fallbackDescriptor = {}) {
  const record = item && typeof item === 'object' ? item : {}

  const fallback = getFoodFallbackImage({
    id: record._id || record.id || record.itemId || fallbackDescriptor.id,
    name: fallbackDescriptor.name || record.name || record.itemName,
    category:
      fallbackDescriptor.category ||
      record.category ||
      record.categoryName ||
      record.type,
    description: fallbackDescriptor.description || record.description,
    tags: fallbackDescriptor.tags || record.tags,
  })

  const remote = findRemoteImage(record, [
    'imageUrl',
    'image',
    'thumbnailUrl',
    'thumbnail',
    'photoUrl',
  ])

  return {
    src: remote || fallback,
    fallback,
    hasRemote: Boolean(remote),
  }
}
