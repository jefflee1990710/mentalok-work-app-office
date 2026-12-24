/** @module office/launch-error — blank documents do not use a file picker. */
export function launchError(blank:boolean,error:unknown) {
  if (error && typeof error==='object' && 'code' in error && error.code==='SDK_DENIED') {
    return '無法使用 Office 編輯引擎。請確認已安裝相符的引擎，並已授予 Runtime 權限。';
  }
  return blank ? 'Office 編輯引擎啟動失敗。請檢查引擎是否可用，再按「新增空白」重試。'
    : '無法開啟副本。請檢查文件格式、8 MiB 大小限制、新檔名及編輯引擎狀態。';
}
