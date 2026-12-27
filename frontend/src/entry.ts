if (/^\/app\/?$/.test(location.pathname)) {
  document.title = "BLACKBOX · Workspace";
  void import("./workspace/App");
} else {
  void import("./main");
}
