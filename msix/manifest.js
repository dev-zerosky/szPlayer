const { productName } = require('../package.json')
const { formats } = require('../associations')

function escapeXml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function manifest(identity, version, arch = 'x64') {
  if (!['x64', 'arm64'].includes(arch)) throw Error('Unsupported MSIX architecture')
  const { name, publisher, publisherDisplayName, displayName } = identity
  if (![name, publisher, publisherDisplayName, displayName].every(v => typeof v === 'string' && v.trim() === v && v)) {
    throw Error('Complete all four Partner Center fields in msix/identity.json')
  }
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(name) || !/^CN=.+/.test(publisher)) throw Error('Invalid MSIX identity')
  if (!/^[1-9]\d*\.\d+\.\d+\.0$/.test(version) || version.split('.').some(n => +n > 65535)) {
    throw Error('Expected Major.Minor.Build.0 with Major >= 1 and each component <= 65535')
  }
  const title = escapeXml(displayName)
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap rescap">
  <Identity Name="${name}" Publisher="${escapeXml(publisher)}" Version="${version}" ProcessorArchitecture="${arch}"/>
  <Properties>
    <DisplayName>${title}</DisplayName>
    <PublisherDisplayName>${escapeXml(publisherDisplayName)}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0"/>
  </Dependencies>
  <Resources>
    <Resource Language="ko-KR"/><Resource Language="en-US"/>
    <Resource Language="ja-JP"/><Resource Language="zh-CN"/>
  </Resources>
  <Applications>
    <Application Id="szPlayer" Executable="${escapeXml(productName)}.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${title}" Description="${title}"
        Square44x44Logo="Assets\\Square44x44Logo.png" Square150x150Logo="Assets\\Square150x150Logo.png"
        BackgroundColor="transparent"/>
      <Extensions>
        <uap:Extension Category="windows.fileTypeAssociation">
          <uap:FileTypeAssociation Name="szplayer.video">
            <uap:SupportedFileTypes>
${formats.map(ext => '              <uap:FileType>' + ext + '</uap:FileType>').join('\n')}
            </uap:SupportedFileTypes>
          </uap:FileTypeAssociation>
        </uap:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
</Package>
`
}

module.exports = manifest
