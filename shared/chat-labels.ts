/** @module office/chat-labels — launcher guests use the browser locale. */
type Labels=[add:string,ask:string,document:string,selection:string,scope:string,range:string,added:string,error:string];
export const labels:Record<string,Labels>={
  en:['Add to Chat','Ask Agent','Current document','Current selection','Share with chat','Cell range','Added to draft','Could not add. Check the selection, size and permissions.'],
  'zh-Hant':['加入對話','詢問助理','目前文件','目前選取內容','分享至對話','儲存格範圍','已加入草稿','無法加入，請檢查選取內容、大小及權限。'],
  'zh-Hans':['添加到对话','询问助手','当前文档','当前所选内容','分享到对话','单元格范围','已添加到草稿','无法添加，请检查选择内容、大小和权限。'],
  ja:['チャットに追加','エージェントに質問','現在の文書','選択範囲','チャットに共有','セル範囲','下書きに追加しました','追加できません。選択範囲、サイズ、権限を確認してください。'],
  ko:['채팅에 추가','에이전트에게 질문','현재 문서','현재 선택 영역','채팅에 공유','셀 범위','초안에 추가됨','추가할 수 없습니다. 선택 영역, 크기 및 권한을 확인하세요.'],
  es:['Añadir al chat','Preguntar al agente','Documento actual','Selección actual','Compartir en el chat','Rango de celdas','Añadido al borrador','No se pudo añadir. Revisa la selección, el tamaño y los permisos.'],
  fr:['Ajouter au chat','Demander à l’agent','Document actuel','Sélection actuelle','Partager dans le chat','Plage de cellules','Ajouté au brouillon','Ajout impossible. Vérifiez la sélection, la taille et les permissions.'],
  de:['Zum Chat hinzufügen','Agent fragen','Aktuelles Dokument','Aktuelle Auswahl','Im Chat teilen','Zellbereich','Zum Entwurf hinzugefügt','Hinzufügen fehlgeschlagen. Auswahl, Größe und Berechtigungen prüfen.'],
  pt:['Adicionar ao chat','Perguntar ao agente','Documento atual','Seleção atual','Compartilhar no chat','Intervalo de células','Adicionado ao rascunho','Não foi possível adicionar. Verifique a seleção, o tamanho e as permissões.'],
  vi:['Thêm vào trò chuyện','Hỏi trợ lý','Tài liệu hiện tại','Vùng chọn hiện tại','Chia sẻ vào trò chuyện','Phạm vi ô','Đã thêm vào bản nháp','Không thể thêm. Kiểm tra vùng chọn, kích thước và quyền.'],
  th:['เพิ่มในแชต','ถามผู้ช่วย','เอกสารปัจจุบัน','ส่วนที่เลือก','แชร์ในแชต','ช่วงเซลล์','เพิ่มในฉบับร่างแล้ว','เพิ่มไม่ได้ โปรดตรวจสอบส่วนที่เลือก ขนาด และสิทธิ์'],
  id:['Tambahkan ke obrolan','Tanya agen','Dokumen saat ini','Pilihan saat ini','Bagikan ke obrolan','Rentang sel','Ditambahkan ke draf','Tidak dapat menambahkan. Periksa pilihan, ukuran, dan izin.'],
};
export function chatLabels(language:string){
  const locale=new Intl.Locale(language).maximize();
  return labels[locale.language==='zh'?`zh-${locale.script}`:locale.language]??labels.en;
}
