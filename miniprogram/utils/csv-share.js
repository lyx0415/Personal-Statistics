const F = require('./format');
const Backup = require('./backup');
const { failure, tip } = require('./local');

function share(csv, title) {
  const time = new Date();
  const suffix = [time.getHours(), time.getMinutes(), time.getSeconds()].map(F.pad2).join('');
  const fileName = title + '_' + F.todayStr() + '_' + suffix + '.csv';
  const canShare = typeof wx.shareFileMessage === 'function' && !!wx.getFileSystemManager;
  wx.showActionSheet({
    itemList: canShare ? ['分享 CSV 文件', '复制 CSV 内容'] : ['复制 CSV 内容'],
    success: (res) => {
      try {
        if (!canShare || res.tapIndex !== 0) return wx.setClipboardData({
          data: csv, fail: () => tip('复制失败，请尝试分享文件'),
        });
        const fs = wx.getFileSystemManager();
        const filePath = wx.env.USER_DATA_PATH + '/' + fileName;
        fs.writeFile({
          filePath, data: csv, encoding: 'utf8',
          success: () => {
            const cleanup = () => fs.unlink({ filePath });
            try {
              wx.shareFileMessage({
                filePath, fileName, complete: cleanup,
                fail: (error) => { if (!/cancel/.test(error.errMsg)) tip('文件分享失败，可改用复制'); },
              });
            } catch (error) { cleanup(); failure(error); }
          },
          fail: () => tip('写入文件失败，请检查存储空间'),
        });
      } catch (error) { failure(error); }
    },
  });
}

function backup() {
  let text;
  try { text = Backup.exportAll(); }
  catch (err) { return tip(err.message || '备份失败，请检查本机存储'); }
  share(text, '日常记录_完整备份');
}

module.exports = { share, backup };
