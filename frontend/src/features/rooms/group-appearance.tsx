import type { ReactNode } from 'react'
import { CameraIcon, PenIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'
import { PhotoInput } from '../../components/ui/photo-input'
import './group-settings.css'

export function GroupAppearance({ avatar, background, changePhoto, onInvalidFile, disabled }: {
  avatar: ReactNode
  background?: { image: string; open: () => void }
  changePhoto?: (file: File | undefined) => void
  onInvalidFile: (message: string) => void
  disabled?: boolean
}) {
  return <div className="group-appearance">
    {changePhoto ? <PhotoInput size="tile" overlay label="Group photo" className="group-photo-control" disabled={disabled}
      onInvalidFile={onInvalidFile} onFileChange={changePhoto}>
      <span className="group-photo-preview">{avatar}<span className="group-edit-mark"><CameraIcon size={14} aria-hidden="true"/></span></span>
    </PhotoInput> : <div className="group-photo-static"><span className="group-photo-preview">{avatar}</span><span>Group photo</span></div>}
    {background && <Button size="tile" variant="unstyled" disabled={disabled} className="group-wall-control" onClick={background.open}>
      <span className="group-wall-preview" style={{ backgroundImage: background.image }}>
        <span className="group-edit-mark"><PenIcon size={14} aria-hidden="true"/></span>
      </span>
      <span>Chat background</span>
    </Button>}
  </div>
}
