export interface LinkedTransportRef {
  id: string
  type: string
  label: string
}

/** Normalizuje powiązane transporty aktywności — obsługuje zarówno nowy format
 * tablicowy (`linkedTransports`), jak i stary pojedynczy (`linkedTransportId` itd.). */
export function getLinkedTransports(item: any): LinkedTransportRef[] {
  if (Array.isArray(item?.linkedTransports)) {
    return item.linkedTransports.filter((t: any) => t?.id)
  }
  if (item?.linkedTransportId) {
    return [{
      id: item.linkedTransportId,
      type: item.linkedTransportType ?? '',
      label: item.linkedTransportLabel ?? '',
    }]
  }
  return []
}
