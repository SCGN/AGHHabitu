# Matriz de Seguridad por Lenguaje y Ecosistema

Sinks peligrosos, fuentes no confiables (sources) y remediaciones seguras por tecnología.

---

## 1. JavaScript / TypeScript / Node.js
- **Inyección y RCE**:
  - *Sinks*: `eval()`, `Function()`, `child_process.exec()`, `vm.runInContext()`, `setTimeout(string)`.
  - *Remediación*: `child_process.execFile()` / `spawn()` con arrays de argumentos y sin `shell: true`.
- **Prototype Pollution**:
  - *Sinks*: `lodash.merge`, `Object.assign`, deep merge manual sobre `__proto__`, `constructor.prototype`.
  - *Remediación*: `Object.create(null)`, `Map`, congelar prototipos `Object.freeze(Object.prototype)` o validar keys (`!key.includes('__proto__')`).
- **Deserialización & Parsing**:
  - *Sinks*: `serialize-javascript`, `node-serialize` (RCE vía IIFE).
  - *Remediación*: `JSON.parse` con validación de esquema tipada (`zod`, `valibot`, `typebox`).
- **XSS & Template Injection**:
  - *Sinks*: `dangerouslySetInnerHTML`, `innerHTML`, `document.write()`, plantillas sin autoescape.
  - *Remediación*: `textContent`, DOMPurify, sanitización contextual, Content Security Policy (CSP).
- **Path Traversal**:
  - *Sinks*: `fs.readFile(path.join(base, userInput))`.
  - *Remediación*: `path.resolve()`, comprobar que `resolvedPath.startsWith(safeBasePath + path.sep)`.

---

## 2. Python
- **RCE & Deserialización Insegura**:
  - *Sinks*: `pickle.loads()`, `yaml.load()` (sin `SafeLoader`), `eval()`, `exec()`, `marshal.loads()`, `shelve`.
  - *Remediación*: `json`, `yaml.safe_load()`, esquemas Pydantic/dataclasses.
- **Command Injection**:
  - *Sinks*: `os.system()`, `os.popen()`, `subprocess.Popen(..., shell=True)`.
  - *Remediación*: `subprocess.run(["cmd", arg1, arg2], shell=False, check=True)`.
- **SQL / ORM Injection**:
  - *Sinks*: `cursor.execute(f"SELECT ... {input}")`, Raw SQL en SQLAlchemy/Django sin parámetros.
  - *Remediación*: Consultas parametrizadas `cursor.execute("SELECT ... %s", (val,))`, ORM seguro.
- **SSTI (Server-Side Template Injection)**:
  - *Sinks*: `jinja2.Template(user_input).render()`, `render_template_string(user_input)`.
  - *Remediación*: Renderizar archivos estáticos con contexto: `render_template('page.html', var=user_input)`.
- **SSRF & XML**:
  - *Sinks*: `requests.get(url)`, `urllib.request.urlopen()`, `xml.etree.ElementTree` (XXE / Billion Laughs).
  - *Remediación*: `defusedxml`, allowlist estricto de URLs/dominios e IPs privadas (RFC 1918/4193).

---

## 3. Java / Kotlin
- **Inyección SQL / JPA / HQL**:
  - *Sinks*: `entityManager.createQuery("... " + input)`, JDBC `Statement.execute()`.
  - *Remediación*: `PreparedStatement`, consultas JPA parametrizadas (`:param`).
- **Deserialización Java (Java Unsafe Deserialization)**:
  - *Sinks*: `ObjectInputStream.readObject()`, XMLDecoder, XStream sin allowlist, fastjson.
  - *Remediación*: Serialización segura (JSON/Jackson con typing restringido), `ValidatingObjectInputStream` / JEP 290 filters.
- **XXE (XML External Entity)**:
  - *Sinks*: `DocumentBuilderFactory`, `SAXParserFactory`, `XMLInputFactory`.
  - *Remediación*: Deshabilitar DTD: `setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)`.
- **SpEL & Expression Injection**:
  - *Sinks*: `SpelExpressionParser.parseExpression(userInput)`.
  - *Remediación*: `SimpleEvaluationContext` en lugar de `StandardEvaluationContext`.
- **LDAP / JNDI Injection (Log4Shell style)**:
  - *Sinks*: `InitialContext.lookup(userInput)`, logs sin filtrar en motores vulnerables.
  - *Remediación*: Deshabilitar JNDI remoto, parametrizar filtros LDAP.

---

## 4. C# / .NET
- **SQL & Entity Framework Injection**:
  - *Sinks*: `DbContext.Database.ExecuteSqlRaw($"... {input}")`, concatenación en SqlCommand.
  - *Remediación*: `ExecuteSqlInterpolated()`, `FromSqlInterpolated()`, `SqlParameter`.
- **Deserialización Insegura**:
  - *Sinks*: `BinaryFormatter.Deserialize()`, `TypeNameHandling.All` en Newtonsoft.Json, `NetDataContractSerializer`.
  - *Remediación*: `System.Text.Json`, `TypeNameHandling.None` o binders de tipos estrictos.
- **XSS & Mass Assignment en ASP.NET Core**:
  - *Sinks*: `Html.Raw()`, bind directo de modelos de entidad en endpoints de controlador.
  - *Remediación*: DTOs / ViewModels específicos, codificación `@Model.Property` (autoescape).
- **Command & Process Execution**:
  - *Sinks*: `Process.Start("cmd.exe", $"/c {input}")`.
  - *Remediación*: `ProcessStartInfo` con `ArgumentList.Add()`, sin pasar por shell intérprete.

---

## 5. Go (Golang)
- **Command Injection**:
  - *Sinks*: `exec.Command("sh", "-c", input)`.
  - *Remediación*: `exec.Command("binary", arg1, arg2)`.
- **SQL Injection**:
  - *Sinks*: `db.Query(fmt.Sprintf("SELECT ... %s", input))`.
  - *Remediación*: `db.Query("SELECT ... WHERE id = $1", id)` o placeholders `?`.
- **Path Traversal & Zip Slip**:
  - *Sinks*: `filepath.Join(base, input)` sin validación de prefijo.
  - *Remediación*: `filepath.Clean()`, verificar `strings.HasPrefix(targetPath, baseDir)`.
- **Race Conditions**:
  - *Vulnerabilidad*: Concurrencia sin locks sobre variables compartidas (goroutines).
  - *Remediación*: `sync.Mutex`, `sync/atomic`, detección con `go test -race`.
- **SSRF**:
  - *Sinks*: `http.Get(userURL)`.
  - *Remediación*: Cliente HTTP con `Control` hook en `net.Dialer` bloqueando IPs privadas/loopback.

---

## 6. Rust
- **Unsafe Code & Memory Safety**:
  - *Sinks*: Bloques `unsafe {}`, casting arbitrario de punteros `std::mem::transmute`, `offset` sin control de límites.
  - *Remediación*: Minimizar `unsafe`, usar abstracciones seguras, auditar con `miri` y `cargo-audit`.
- **Command & SQL Injection**:
  - *Sinks*: `std::process::Command::new("sh").arg("-c").arg(input)`.
  - *Remediación*: `Command::new("bin").arg(arg)`, SQL con `sqlx` (consultas comprobadas en tiempo de compilación).
- **Integer Overflow**:
  - *Remediación*: `checked_add()`, `saturating_add()` o `overflow-checks = true` en release.

---

## 7. C / C++
- **Memory Corruption & Buffer Overflows**:
  - *Sinks*: `strcpy()`, `sprintf()`, `gets()`, `strcat()`, `scanf("%s")`, aritmética de punteros sin comprobación de tamaño.
  - *Remediación*: `strncpy()`, `snprintf()`, `std::string`, `std::vector`, `std::span` (C++20).
- **Use-After-Free & Double Free**:
  - *Sinks*: Punteros crudos, liberación manual `free()`.
  - *Remediación*: RAII, `std::unique_ptr`, `std::shared_ptr`, AddressSanitizer (`-fsanitize=address,undefined`).
- **Format String Vulnerabilities**:
  - *Sinks*: `printf(user_input)`.
  - *Remediación*: `printf("%s", user_input)`.
- **Hardening de Compilación**:
  - Flags: `-fstack-protector-strong`, `-D_FORTIFY_SOURCE=2/-3`, `-Wformat -Wformat-security`, `-fPIE -pie`, `-Wl,-z,relro,-z,now` (Full RELRO).

---

## 8. PHP
- **RCE & File Inclusion**:
  - *Sinks*: `eval()`, `assert()`, `include($file)`, `require($_GET['page'])`, `preg_replace('/.../e', ...)`, `system()`, `passthru()`.
  - *Remediación*: Allowlists rígidos de inclusión, deshabilitar `allow_url_include`, evitar `eval`.
- **Deserialización de Objetos (PHP Object Injection)**:
  - *Sinks*: `unserialize($_POST['data'])`.
  - *Remediación*: `json_decode()`, o `unserialize($str, ['allowed_classes' => false])`.
- **Type Juggling & Loose Comparison**:
  - *Sinks*: `if ($password == 0)`, `md5($val) == md5($other)`.
  - *Remediación*: Comparación estricta `===`, `hash_equals()`, `password_hash()` / `password_verify()`.

---

## 9. Shell / Bash
- **Word Splitting & Globbing Injection**:
  - *Sinks*: `$VAR` sin comillas, `eval "$VAR"`, `$($VAR)`.
  - *Remediación*: Siempre entrecomillar `"$VAR"`, `"${ARRAY[@]}"`, `set -euo pipefail`.
- **Argument Injection**:
  - *Sinks*: Pasar input no saneado como flags (`tar -xf "$USER_FILE"`, un input `-I` ejecuta comandos).
  - *Remediación*: Usar `--` para terminar flags: `rm -- "$FILE"`, `tar -xf -- "$FILE"`.
