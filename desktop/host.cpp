// BlockHex desktop host: a Win32 window with a WebView2 control that shows the packed BlockHex.html.
// The page is embedded in the exe as a resource and served to the control from a virtual https origin, so the
// program is one file and never touches the network. It needs the WebView2 Runtime (part of Windows 11, installed
// with Edge on Windows 10).
//
//   BlockHex.exe                              normal start
//   BlockHex.exe --page <file.html>           show this page instead of the embedded one (tests: build/app_test.html)
//   BlockHex.exe --hash <text>                location.hash of the page (tests: auto=<scenario>)
// With --page the program is in test mode: downloads are cancelled instead of asking where to save.
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <commdlg.h>
#include <wrl.h>
#include <functional>
#include <string>
#include <vector>
#include "WebView2.h"

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

static const wchar_t* ORIGIN = L"https://blockhex.app/";
static const UINT WM_RUN = WM_APP + 1;   // lParam: std::function<void()>* to run from the message loop

static HWND g_wnd;
static ComPtr<ICoreWebView2Controller> g_ctl;
static ComPtr<ICoreWebView2> g_view;
static ComPtr<ICoreWebView2Environment> g_env;
static std::wstring g_page, g_hash;
static std::vector<BYTE> g_pageData;

static void fail(const wchar_t* what, HRESULT hr) {
  wchar_t msg[600];
  swprintf_s(msg, L"%s\n(0x%08X)\n\n本程序需要 Microsoft Edge WebView2 Runtime。Windows 11 自带；Windows 10 请安装 Edge 或从\n"
    L"https://developer.microsoft.com/microsoft-edge/webview2/ 下载“常青版”运行时后重试。", what, (unsigned)hr);
  MessageBoxW(g_wnd, msg, L"BlockHex", MB_ICONERROR);
  PostQuitMessage(1);
}

// the page: the file given with --page, otherwise the resource embedded in the exe
static IStream* pageStream() {
  if (!g_page.empty()) {
    if (g_pageData.empty()) {
      HANDLE f = CreateFileW(g_page.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr);
      if (f == INVALID_HANDLE_VALUE) return nullptr;
      LARGE_INTEGER n; GetFileSizeEx(f, &n);
      g_pageData.resize((size_t)n.QuadPart);
      DWORD got = 0, done = 0;
      while (done < g_pageData.size() && ReadFile(f, g_pageData.data() + done, (DWORD)(g_pageData.size() - done), &got, nullptr) && got) done += got;
      CloseHandle(f);
    }
    return SHCreateMemStream(g_pageData.data(), (UINT)g_pageData.size());
  }
  HRSRC r = FindResourceW(nullptr, MAKEINTRESOURCEW(100), RT_RCDATA);
  if (!r) return nullptr;
  return SHCreateMemStream((const BYTE*)LockResource(LoadResource(nullptr, r)), SizeofResource(nullptr, r));
}

static void resizeView() {
  if (!g_ctl) return;
  RECT rc; GetClientRect(g_wnd, &rc);
  g_ctl->put_Bounds(rc);
}

// a download of the page (exported mesh, session, script): ask where to save it
static void saveAs(ICoreWebView2DownloadStartingEventArgs* args, ICoreWebView2Deferral* deferral) {
  LPWSTR suggested = nullptr;
  args->get_ResultFilePath(&suggested);
  wchar_t path[MAX_PATH * 4] = L"";
  if (suggested) wcsncpy_s(path, PathFindFileNameW(suggested), _TRUNCATE);
  const wchar_t* ext = PathFindExtensionW(path);
  wchar_t filter[200] = L"";
  // "<EXT> 文件 (*.ext)\0*.ext\0所有文件 (*.*)\0*.*\0\0"
  int n = swprintf_s(filter, L"%s 文件 (*%s)", *ext ? ext + 1 : L"", ext) + 1;
  n += swprintf_s(filter + n, 200 - n, L"*%s", *ext ? ext : L".*") + 1;
  n += swprintf_s(filter + n, 200 - n, L"所有文件 (*.*)") + 1;
  n += swprintf_s(filter + n, 200 - n, L"*.*") + 1;
  filter[n] = 0;
  OPENFILENAMEW ofn = { sizeof(ofn) };
  ofn.hwndOwner = g_wnd; ofn.lpstrFile = path; ofn.nMaxFile = ARRAYSIZE(path); ofn.lpstrFilter = filter;
  ofn.lpstrDefExt = *ext ? ext + 1 : nullptr; ofn.lpstrTitle = L"保存";
  ofn.Flags = OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
  if (GetSaveFileNameW(&ofn)) args->put_ResultFilePath(path); else args->put_Cancel(TRUE);
  args->put_Handled(TRUE);   // no download bubble of the browser
  if (suggested) CoTaskMemFree(suggested);
  deferral->Complete();
}

static void onController(HRESULT hr, ICoreWebView2Controller* ctl) {
  if (FAILED(hr) || !ctl) { fail(L"无法创建 WebView2 控件。", hr); return; }
  g_ctl = ctl;
  g_ctl->get_CoreWebView2(&g_view);
  ComPtr<ICoreWebView2Settings> st;
  g_view->get_Settings(&st);
  st->put_IsStatusBarEnabled(FALSE);
  st->put_AreDefaultContextMenusEnabled(FALSE);
  st->put_IsZoomControlEnabled(FALSE);
  ComPtr<ICoreWebView2Settings3> st3;
  if (SUCCEEDED(st.As(&st3))) st3->put_AreBrowserAcceleratorKeysEnabled(FALSE);   // no F5 / Ctrl+P / Ctrl+F of the browser

  std::wstring filter = std::wstring(ORIGIN) + L"*";
  g_view->AddWebResourceRequestedFilter(filter.c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
  g_view->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(
    [](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* a) -> HRESULT {
      ComPtr<ICoreWebView2WebResourceRequest> rq; a->get_Request(&rq);
      LPWSTR uri = nullptr; rq->get_Uri(&uri);
      std::wstring u = uri ? uri : L""; CoTaskMemFree(uri);
      size_t q = u.find_first_of(L"?#"); if (q != std::wstring::npos) u.resize(q);
      ComPtr<ICoreWebView2WebResourceResponse> rs;
      ComPtr<IStream> body;
      if (u == std::wstring(ORIGIN) + L"index.html") body.Attach(pageStream());
      if (body) g_env->CreateWebResourceResponse(body.Get(), 200, L"OK", L"Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store", &rs);
      else g_env->CreateWebResourceResponse(nullptr, 404, L"Not Found", L"", &rs);
      a->put_Response(rs.Get());
      return S_OK;
    }).Get(), nullptr);

  // links never open a second window
  g_view->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
    [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* a) -> HRESULT { a->put_Handled(TRUE); return S_OK; }).Get(), nullptr);

  ComPtr<ICoreWebView2_4> v4;
  if (SUCCEEDED(g_view.As(&v4))) v4->add_DownloadStarting(Callback<ICoreWebView2DownloadStartingEventHandler>(
    [](ICoreWebView2*, ICoreWebView2DownloadStartingEventArgs* a) -> HRESULT {
      if (!g_page.empty()) { a->put_Cancel(TRUE); a->put_Handled(TRUE); return S_OK; }   // test mode
      ComPtr<ICoreWebView2DownloadStartingEventArgs> args = a;
      ComPtr<ICoreWebView2Deferral> d; a->GetDeferral(&d);
      // the dialog runs its own message loop, which must not happen inside the event handler
      PostMessageW(g_wnd, WM_RUN, 0, (LPARAM) new std::function<void()>([args, d] { saveAs(args.Get(), d.Get()); }));
      return S_OK;
    }).Get(), nullptr);

  resizeView();
  g_ctl->put_IsVisible(TRUE);
  std::wstring url = std::wstring(ORIGIN) + L"index.html";
  if (!g_hash.empty()) url += L"#" + g_hash;
  g_view->Navigate(url.c_str());
  g_ctl->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
}

static LRESULT CALLBACK wndProc(HWND h, UINT m, WPARAM w, LPARAM l) {
  switch (m) {
    case WM_SIZE: resizeView(); return 0;
    case WM_SETFOCUS: if (g_ctl) g_ctl->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC); return 0;
    case WM_RUN: { auto* f = (std::function<void()>*) l; (*f)(); delete f; return 0; }
    case WM_DESTROY: if (g_ctl) { g_ctl->Close(); g_ctl.Reset(); } PostQuitMessage(0); return 0;
  }
  return DefWindowProcW(h, m, w, l);
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, PWSTR, int show) {
  int argc = 0;
  LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
  for (int i = 1; i + 1 < argc; i++) {
    if (!wcscmp(argv[i], L"--page")) g_page = argv[++i];
    else if (!wcscmp(argv[i], L"--hash")) g_hash = argv[++i];
  }
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

  WNDCLASSEXW wc = { sizeof(wc) };
  wc.lpfnWndProc = wndProc; wc.hInstance = inst; wc.lpszClassName = L"BlockHexMain";
  wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  wc.hIcon = LoadIconW(inst, MAKEINTRESOURCEW(1)); wc.hIconSm = wc.hIcon;
  wc.hbrBackground = CreateSolidBrush(RGB(0x2b, 0x35, 0x50));
  RegisterClassExW(&wc);
  g_wnd = CreateWindowExW(0, wc.lpszClassName, L"BlockHex 分块六面体网格", WS_OVERLAPPEDWINDOW,
    CW_USEDEFAULT, CW_USEDEFAULT, 1500, 950, nullptr, nullptr, inst, nullptr);
  ShowWindow(g_wnd, show);
  UpdateWindow(g_wnd);

  // profile of the control (cache, settings): per user, next to nothing else
  wchar_t data[MAX_PATH] = L"";
  SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, 0, data);
  std::wstring profile = std::wstring(data) + (g_page.empty() ? L"\\BlockHex\\WebView2" : L"\\BlockHex\\WebView2-test");
  HRESULT hr = CreateCoreWebView2EnvironmentWithOptions(nullptr, profile.c_str(), nullptr,
    Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>([](HRESULT hr, ICoreWebView2Environment* env) -> HRESULT {
      if (FAILED(hr) || !env) { fail(L"无法启动 WebView2。", hr); return S_OK; }
      g_env = env;
      env->CreateCoreWebView2Controller(g_wnd, Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
        [](HRESULT hr, ICoreWebView2Controller* c) -> HRESULT { onController(hr, c); return S_OK; }).Get());
      return S_OK;
    }).Get());
  if (FAILED(hr)) fail(L"没有找到 WebView2 Runtime。", hr);

  MSG msg;
  while (GetMessageW(&msg, nullptr, 0, 0) > 0) { TranslateMessage(&msg); DispatchMessageW(&msg); }
  CoUninitialize();
  return (int)msg.wParam;
}
