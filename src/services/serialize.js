export function toNumber(value) {
  if (value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function publicLocation(user) {
  if (!user) return null;
  return {
    city: user.city ?? null,
    neighborhood: user.neighborhood ?? null,
    latitude: toNumber(user.latitude),
    longitude: toNumber(user.longitude),
  };
}

export function publicRating(user) {
  return {
    average: toNumber(user?.ratingAverage) ?? 0,
    count: user?.ratingCount ?? 0,
  };
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    image: user.image ?? null,
    location: publicLocation(user),
    rating: publicRating(user),
  };
}

export function publicCategory(category) {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    parentId: category.parentId ?? null,
  };
}

export function publicImage(image) {
  return {
    id: image.id,
    url: image.url,
    sortOrder: image.sortOrder,
    isPrimary: Boolean(image.isPrimary),
  };
}

export function publicItem(item, extras = {}) {
  const images = [...(extras.images ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const primary = images.find((image) => image.isPrimary) ?? images[0] ?? null;

  return {
    id: item.id,
    ownerId: item.ownerId,
    name: item.name,
    details: item.details,
    condition: item.condition,
    usageDuration: item.usageDuration ?? null,
    status: item.status,
    reservedTradeId: item.reservedTradeId ?? null,
    isVariable: Boolean(extras.isVariable),
    tags: extras.tags ?? [],
    categories: extras.categories ?? [],
    images: images.map(publicImage),
    primaryImage: primary ? publicImage(primary) : null,
    location: extras.location ?? null,
    owner: extras.owner ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
