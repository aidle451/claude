// 「作れたか確かめる」の決まり（peer-group.md §2.6.2）。判定と結果の文言を1か所に置き、
// 確かめを持つ hook（useGroupCreate）と表示の部品（GroupCreateView）の両方から読む（コードレビュー C2 提案2）

/** 「作れたか確かめる」の状態。idle は押す前 */
export type CreatedCheck = 'idle' | 'checking' | 'found' | 'not-found' | 'failed';

/** 「作れたか確かめる」で見る network の部分 */
type CreatedCheckNetwork = {
  groups: readonly { id: string; name: string; memberCount: number }[];
  memberships: readonly { group: string; peer: string }[];
};

/**
 * 「作れたか確かめる」の判定。送った名前と同じ名前で、メンバーが1人で、自分との線があるグループを返す。
 * memberCount 1 を見るのは、同じ名前のほかの人のグループや、自分が加わった前からあるグループを「作れた」と取り違えないため
 */
export function findCreatedGroup(
  network: CreatedCheckNetwork,
  sentName: string,
  myId: string,
): CreatedCheckNetwork['groups'][number] | undefined {
  return network.groups.find(
    (g) =>
      g.name === sentName &&
      g.memberCount === 1 &&
      network.memberships.some((m) => m.group === g.id && m.peer === myId),
  );
}

/** 「作れたか確かめる」の結果の文（name は送った名前） */
export function createdCheckText(check: CreatedCheck, name: string, nameTaken = false): string {
  switch (check) {
    case 'idle':
      return '';
    case 'checking':
      return '確かめています…';
    case 'found':
      return `「${name}」は作れていました。もう一度「作る」を押す必要はありません。入力は「やめる」で閉じられます。`;
    case 'not-found':
      // 409（同じ名前がある）の後なら「作れていない・もう一度作る」は誤り（押すとまた 409）なので文を替える（peer-group.md §7.5）
      if (nameTaken) {
        return `「${name}」は、あなたが作ったピアグループではありませんでした（同じ名前のピアグループがほかにあります）。名前を変えて、もう一度「作る」を押してください。`;
      }
      return `「${name}」は見つかりませんでした。作れていないようです。直前まで接続できなかった時は、少し待ってからもう一度確かめてください。それでも見つからない時は、もう一度「作る」を押してください（入力はそのまま残っています）。`;
    case 'failed':
      return 'まだ確かめられません（つながりの図を読み込めませんでした）。作れていることもあるので、「作る」はまだ押さずに、少し時間をおいてから、もう一度「作れたか確かめる」を押してください。';
  }
}
