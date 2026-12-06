import PhotoWorkbench from '../../features/photo-editor/PhotoWorkbench'

/** Travel editor step: this travel's frames (linked from the NAS by date, or uploaded). */
export default function StepPhotos({ travelId }: { travelId: string }) {
  return <PhotoWorkbench travelId={travelId} />
}
